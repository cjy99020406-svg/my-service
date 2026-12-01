import { NextResponse } from "next/server";
import { db, loadComparePrices, loadPriceRows } from "../../lib/db";
import { loadCatalog } from "../../lib/catalog";
import { BRANCHES, MAX_PRICE, compareVendorsFor, type Branch, type OrderLine, type OrderRecord } from "../../app/data";

// 발주 기록 API (service-prd.md Phase 2)
// GET  /api/orders?branch=마곡점  → 최근 기록 목록 (branch 생략 시 전체)
// POST /api/orders { branch, orderDate, qty: { [itemId]: number }, prices?: { [itemId]: 원 } } → 저장
//      prices는 변동 단가 품목에만 적용 (발주할 때 넣은 그날 단가). 그 값이 다음 발주의 기본 단가가 된다.

export const dynamic = "force-dynamic";


type Row = { id: string; branch: Branch; order_date: string; items: OrderLine[]; created_at: Date };

function toRecord(r: Row): OrderRecord {
  return {
    id: Number(r.id),
    branch: r.branch,
    orderDate: r.order_date,
    items: r.items,
    createdAt: r.created_at.toISOString(),
  };
}

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(req: Request) {
  const branch = new URL(req.url).searchParams.get("branch");
  if (branch && !BRANCHES.includes(branch as Branch)) return fail("지점 이름이 올바르지 않아요.");
  try {
    const sql = await db();
    const rows = branch
      ? await sql<Row[]>`
          select id, branch, to_char(order_date, 'YYYY-MM-DD') as order_date, items, created_at
          from public.orders where branch = ${branch}
          order by order_date desc, created_at desc limit 100`
      : await sql<Row[]>`
          select id, branch, to_char(order_date, 'YYYY-MM-DD') as order_date, items, created_at
          from public.orders
          order by order_date desc, created_at desc limit 100`;
    return NextResponse.json({ orders: rows.map(toRecord) });
  } catch (e) {
    console.error(e);
    return fail("기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", 500);
  }
}

export async function POST(req: Request) {
  let body: { branch?: unknown; orderDate?: unknown; qty?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail("요청 형식이 올바르지 않아요.");
  }
  const { branch, orderDate, qty } = body;
  const priceIn = (body as { prices?: unknown }).prices;
  // Phase 6: 이번 발주에서만 더 싼 다른 발주처로 옮긴 품목 { itemId: vendorId }
  const viaIn = (body as { via?: unknown }).via;
  const via = viaIn && typeof viaIn === "object" && !Array.isArray(viaIn) ? (viaIn as Record<string, unknown>) : {};
  if (typeof branch !== "string" || !BRANCHES.includes(branch as Branch)) return fail("지점을 골라 주세요.");
  if (typeof orderDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(orderDate) || isNaN(Date.parse(orderDate)))
    return fail("발주 날짜가 올바르지 않아요.");
  if (!qty || typeof qty !== "object" || Array.isArray(qty)) return fail("수량 정보가 없어요.");

  // 품목 이름·발주처는 서버의 품목 목록 기준으로 다시 채운다
  const prices: Record<string, number> = {};
  const variable = new Set<string>();
  let compare: Record<string, Record<string, number>> = {};
  let ITEM_BY_ID: Map<string, { name: string; vendor: string; unit?: string }>;
  try {
    ITEM_BY_ID = new Map((await loadCatalog()).catalog.items.map((it) => [it.id, it]));
    compare = await loadComparePrices();
    for (const r of await loadPriceRows()) {
      if (r.price !== null) prices[r.item_id] = r.price;
      if (r.variable) variable.add(r.item_id);
    }
  } catch (e) {
    console.error(e);
    return fail("저장하지 못했어요. 잠시 후 다시 시도해 주세요.", 500);
  }
  const items: OrderLine[] = [];
  const moved = new Set<string>();
  for (const [id, raw] of Object.entries(qty as Record<string, unknown>)) {
    const it = ITEM_BY_ID.get(id);
    const n = typeof raw === "number" ? Math.floor(raw) : NaN;
    if (!it || !(n >= 1 && n <= 999)) continue;
    const line: OrderLine = { id, name: it.name, vendor: it.vendor, qty: n };
    if (it.unit) line.unit = it.unit;
    const override =
      variable.has(id) && priceIn && typeof priceIn === "object" ? (priceIn as Record<string, unknown>)[id] : undefined;
    if (typeof override === "number" && Number.isInteger(override) && override >= 0 && override <= MAX_PRICE) {
      line.price = override; // 변동 단가: 이번 발주 때 넣은 값
    } else if (prices[id] !== undefined) {
      line.price = prices[id]; // 저장 시점 단가를 함께 남긴다
    }
    const to = via[id];
    if (typeof to === "string" && compareVendorsFor(it.vendor).includes(to) && compare[id]?.[to] !== undefined) {
      line.vendor = to; // 더 싼 곳으로 옮김: 그 발주처와 그곳 가격으로 기록
      line.price = compare[id][to];
      moved.add(id);
    }
    items.push(line);
  }
  // 변동 단가 품목은 이번에 쓴 단가를 다음 발주의 기본값으로 남긴다
  const lastPrices = items.filter((l) => variable.has(l.id) && !moved.has(l.id) && l.price !== undefined && l.price !== prices[l.id]);
  if (items.length === 0) return fail("수량을 넣은 품목이 없어요.");

  try {
    const sql = await db();
    const [row] = await sql.begin(async (tx) => {
      for (const l of lastPrices) {
        await tx`update public.item_prices set price = ${l.price!}, updated_at = now() where item_id = ${l.id}`;
      }
      return tx<Row[]>`
        insert into public.orders (branch, order_date, items)
        values (${branch}, ${orderDate}, ${tx.json(items)})
        returning id, branch, to_char(order_date, 'YYYY-MM-DD') as order_date, items, created_at`;
    });
    return NextResponse.json({ order: toRecord(row) }, { status: 201 });
  } catch (e) {
    console.error(e);
    return fail("저장하지 못했어요. 잠시 후 다시 시도해 주세요.", 500);
  }
}
