import { NextResponse } from "next/server";
import { db } from "../../lib/db";
import { loadCatalog } from "../../lib/catalog";
import { BRANCHES, DAY_NAMES, isActiveOn, type Branch, type Catalog, type OrderLine } from "../../app/data";

// AI 수량 추천 (service-prd.md Phase 4) — Gemini 사용
// POST /api/recommend { branch, orderDate: "YYYY-MM-DD" }
// → { recommendations: [{ id, qty, reason }], basedOn: 기록 건수 } 또는 { recommendations: [], notice }
//
// 다른 AI로 바꾸고 싶으면 아래 askGemini 함수만 교체하면 된다.
// 키(GEMINI_API_KEY)는 서버 환경변수에서만 읽는다. 화면 코드·NEXT_PUBLIC_ 변수에 넣지 않는다.

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MIN_ORDERS = 2; // 이보다 기록이 적으면 추천하지 않는다
const HISTORY_DAYS = 56; // 최근 8주

type Rec = { id: string; qty: number; reason: string };

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function addDaysIso(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

function weekday(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// 기본 모델이 붐비면(503·429) 가벼운 모델로 한 번 더 시도한다
const MODELS = [process.env.GEMINI_MODEL || "gemini-flash-latest", "gemini-flash-lite-latest"];

async function askGemini(prompt: string): Promise<Rec[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error("no key"), { code: "NO_KEY" });
  const base = process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com"; // 테스트용으로만 바꾼다
  let lastError: Error | null = null;
  for (const model of [...new Set(MODELS)]) {
    const res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                id: { type: "STRING" },
                qty: { type: "INTEGER" },
                reason: { type: "STRING" },
              },
              required: ["id", "qty", "reason"],
            },
          },
        },
      }),
    }).catch((e: Error) => e);
    if (res instanceof Error) {
      lastError = res; // 시간 초과 등 → 다음 모델
      continue;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      lastError = Object.assign(new Error(`gemini ${model} ${res.status}: ${text.slice(0, 300)}`), { code: "AI_FAIL" });
      if (res.status === 503 || res.status === 429 || res.status >= 500) continue;
      throw lastError;
    }
    const data = await res.json();
    const text: string =
      data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw Object.assign(new Error("not array"), { code: "AI_FAIL" });
    return parsed;
  }
  throw Object.assign(lastError ?? new Error("AI 실패"), { code: "AI_FAIL" });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const branch = body?.branch;
  const orderDate = body?.orderDate;
  if (typeof branch !== "string" || !BRANCHES.includes(branch as Branch)) return fail("지점을 골라 주세요.", 400);
  if (typeof orderDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) return fail("날짜가 올바르지 않아요.", 400);

  let catalog: Catalog;
  try {
    catalog = (await loadCatalog()).catalog;
  } catch (e) {
    console.error(e);
    return fail("품목 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", 500);
  }
  const day = weekday(orderDate);
  const groups = catalog.groups.filter((g) => g.days.includes(day));
  const groupIds = new Set(groups.map((g) => g.id));
  const orderable = new Map(
    catalog.items.filter((it) => groupIds.has(it.group) && isActiveOn(it, orderDate)).map((it) => [it.id, it]),
  );

  // 최근 8주 이 지점 기록
  let rows: { order_date: string; items: OrderLine[] }[];
  try {
    const sql = await db();
    rows = await sql<{ order_date: string; items: OrderLine[] }[]>`
      select to_char(order_date, 'YYYY-MM-DD') as order_date, items from public.orders
      where branch = ${branch} and order_date >= ${addDaysIso(orderDate, -HISTORY_DAYS)} and order_date < ${orderDate}
      order by order_date`;
  } catch (e) {
    console.error(e);
    return fail("기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", 500);
  }
  if (rows.length < MIN_ORDERS) {
    return NextResponse.json({
      recommendations: [],
      basedOn: rows.length,
      notice: `${branch}의 최근 발주 기록이 ${rows.length}건이라 아직 추천하기 어려워요. '발주 완료'로 기록이 ${MIN_ORDERS}건 이상 쌓이면 추천해 드려요.`,
    });
  }

  // 품목별 과거 주문 (오늘 발주 가능한 품목만)
  const history: Record<string, { name: string; orders: string[] }> = {};
  for (const r of rows) {
    for (const l of r.items) {
      // 이름이 같으면 같은 품목으로 본다 (예: 12월 한정으로 발주처만 바뀐 새우)
      const target = orderable.has(l.id) ? l.id : [...orderable.values()].find((it) => it.name === l.name)?.id;
      if (!target) continue;
      (history[target] ??= { name: orderable.get(target)!.name, orders: [] }).orders.push(
        `${r.order_date}(${DAY_NAMES[weekday(r.order_date)]}) ${l.qty}`,
      );
    }
  }
  if (Object.keys(history).length === 0) {
    return NextResponse.json({
      recommendations: [],
      basedOn: rows.length,
      notice: "오늘 발주할 수 있는 품목 중에 최근에 주문한 기록이 있는 게 없어요.",
    });
  }

  const rules = groups
    .map((g) => `- ${g.title}: ${g.rule}${g.dayNotes?.[day] ? ` / 오늘: ${g.dayNotes[day]}` : ""}`)
    .join("\n");
  // AI에는 짧은 번호(i1, i2…)로 보내고 답을 다시 품목 id로 바꾼다 (긴 id는 AI가 잘라 쓰는 일이 있다)
  const keyToId = new Map<string, string>();
  const itemLines = Object.entries(history)
    .map(([id, h], i) => {
      const it = orderable.get(id)!;
      const key = `i${i + 1}`;
      keyToId.set(key, id);
      return `- ${key} | ${h.name}${it.note ? ` (${it.note})` : ""}${it.unit ? ` | 단위: ${it.unit}` : ""} | 지난 주문: ${h.orders.join(", ")}`;
    })
    .join("\n");

  const prompt = `너는 파스타 레스토랑 "우기파스타 ${branch}"의 발주를 돕는 도우미야.
오늘은 ${orderDate}(${DAY_NAMES[day]}요일)이고, 아래는 오늘 발주할 수 있는 품목의 최근 8주 주문 기록이야 (날짜(요일) 수량).

[오늘 발주처 규칙]
${rules}

[품목별 지난 주문]
${itemLines}

할 일:
- 지난 주문의 주기(같은 요일 반복, 며칠 간격 등)와 수량을 보고, 오늘 주문하는 게 맞는 품목만 골라 추천 수량을 정해.
- 규칙의 "금요일 토·월 분량", "목요일 금·토·일 사용량", "일수+2", "일수+1" 같은 메모가 있으면 수량에 반영해.
- 최근에 주문해서 아직 주문할 때가 아닌 품목은 빼.
- id에는 위 목록 맨 앞의 번호(예: i1)를 그대로 써. qty는 1 이상의 정수.
- reason은 점장님이 바로 이해할 한국어 한 문장(30자 안팎). 예: "최근 3주 목요일마다 3씩 주문"
- JSON 배열로만 답해.`;

  let raw: Rec[];
  try {
    raw = await askGemini(prompt);
  } catch (e) {
    const code = (e as { code?: string }).code;
    console.error(e);
    if (code === "NO_KEY") return fail("AI 키가 아직 설정되지 않았어요. 관리자에게 알려 주세요.", 503);
    return fail("AI 추천을 받지 못했어요. 잠시 후 다시 시도해 주세요.", 502);
  }

  // AI 답을 그대로 믿지 않고 검사한다
  const seen = new Set<string>();
  const recommendations: Rec[] = [];
  for (const r of raw) {
    const id = r && typeof r.id === "string" ? keyToId.get(r.id.trim()) : undefined;
    if (!id || seen.has(id)) continue;
    const qty = Math.round(Number(r.qty));
    if (!(qty >= 1 && qty <= 999)) continue;
    seen.add(id);
    recommendations.push({ id, qty, reason: String(r.reason ?? "").slice(0, 80) });
  }
  return NextResponse.json({ recommendations, basedOn: rows.length });
}
