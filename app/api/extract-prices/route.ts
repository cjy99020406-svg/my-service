import { NextResponse } from "next/server";
import { loadCatalog } from "../../lib/catalog";
import { GeminiError, generateJson } from "../../lib/gemini";
import { COMPARE_VENDORS, MAX_PRICE } from "../../app/data";

// 명세서·주문내역 사진으로 단가 읽기 (service-prd.md Phase 6 B)
// POST { image: "data:image/jpeg;base64,…", vendorId }
// → { lines: [{ read: 사진에 적힌 이름, price: 단가, itemId: 짝지은 우리 품목 id | null }] }
// 사진은 Gemini에 보내 읽기만 하고 어디에도 저장하지 않는다.

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_IMAGE_CHARS = 4_000_000; // 폰에서 줄여서 보내므로 보통 0.5MB 안쪽

type Raw = { name: string; price: number; key: string };

const SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: { name: { type: "STRING" }, price: { type: "INTEGER" }, key: { type: "STRING" } },
    required: ["name", "price", "key"],
  },
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const image = body?.image;
  const vendorId = body?.vendorId;
  const m = typeof image === "string" ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image) : null;
  if (!m) return NextResponse.json({ error: "사진을 읽지 못했어요. 다시 골라 주세요." }, { status: 400 });
  if (image.length > MAX_IMAGE_CHARS) return NextResponse.json({ error: "사진이 너무 커요." }, { status: 413 });

  let catalog;
  try {
    catalog = (await loadCatalog()).catalog;
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "품목 목록을 불러오지 못했어요." }, { status: 500 });
  }
  const vendor = catalog.vendors.find((v) => v.id === vendorId);
  if (!vendor) return NextResponse.json({ error: "발주처를 골라 주세요." }, { status: 400 });

  // 이 발주처에서 살 수 있는 품목: 그 발주처 품목 + (CJ·식봄이면) 서로 비교하는 품목
  const candidates = catalog.items.filter(
    (it) => it.vendor === vendor.id || (COMPARE_VENDORS.includes(vendor.id) && COMPARE_VENDORS.includes(it.vendor)),
  );
  const keyToId = new Map<string, string>();
  const list = candidates
    .map((it, i) => {
      const key = `k${i + 1}`;
      keyToId.set(key, it.id);
      return `${key}: ${it.name}${it.unit ? ` (${it.unit} 단위)` : ""}`;
    })
    .join("\n");

  const prompt = `이 사진은 식자재 업체 "${vendor.name}"의 거래명세서, 영수증 또는 주문내역 화면이야.
사진에 적힌 상품마다 상품명과 "단가"(1개·1kg·1박스 같은 1단위 가격, 원)를 읽어 줘. 합계·공급가액·부가세 금액이 아니라 단가야. 단가 칸이 없으면 금액을 수량으로 나눠.
그리고 아래 우리 품목 목록에서 같은 상품을 찾아 key에 그 번호(예: k3)를 적어. 같은 상품이 없으면 key는 빈 문자열.

[우리 품목 목록]
${list}

규칙:
- 사진에 없는 상품은 만들지 마.
- price는 원 단위 정수.
- JSON 배열로만 답해.`;

  let raw: Raw[];
  try {
    raw = await generateJson<Raw[]>(
      [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }],
      SCHEMA,
      25_000,
    );
    if (!Array.isArray(raw)) throw new GeminiError("not array", "AI_FAIL");
  } catch (e) {
    console.error(e);
    if (e instanceof GeminiError && e.code === "NO_KEY")
      return NextResponse.json({ error: "AI 키가 아직 설정되지 않았어요. 관리자에게 알려 주세요." }, { status: 503 });
    return NextResponse.json({ error: "사진을 읽지 못했어요. 글씨가 잘 보이게 다시 찍어 주세요." }, { status: 502 });
  }

  const lines = raw
    .filter((r) => r && typeof r.name === "string" && r.name.trim())
    .map((r) => {
      const price = Math.round(Number(r.price));
      return {
        read: r.name.trim().slice(0, 80),
        price: price >= 0 && price <= MAX_PRICE ? price : null,
        itemId: keyToId.get(String(r.key ?? "").trim()) ?? null,
      };
    })
    .filter((l) => l.price !== null)
    .slice(0, 100);
  return NextResponse.json({ lines });
}
