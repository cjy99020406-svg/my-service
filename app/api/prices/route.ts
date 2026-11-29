import { NextResponse } from "next/server";
import { db, loadPrices } from "../../lib/db";
import { ITEMS, MAX_PRICE } from "../../app/data";

// 품목 단가 API (service-prd.md Phase 3) — 세 지점 공통
// GET → { prices: { [itemId]: 원 } }
// PUT { prices: { [itemId]: 원 | null } } → null이면 단가 삭제

export const dynamic = "force-dynamic";

const ITEM_IDS = new Set(ITEMS.map((it) => it.id));

export async function GET() {
  try {
    return NextResponse.json({ prices: await loadPrices() });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "단가를 불러오지 못했어요." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const input = body?.prices;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return NextResponse.json({ error: "단가 정보가 없어요." }, { status: 400 });
  }
  const upserts: { item_id: string; price: number }[] = [];
  const deletes: string[] = [];
  for (const [id, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!ITEM_IDS.has(id)) continue;
    if (raw === null) deletes.push(id);
    else if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= MAX_PRICE)
      upserts.push({ item_id: id, price: raw });
    else return NextResponse.json({ error: "단가는 0 이상 숫자로 넣어 주세요." }, { status: 400 });
  }
  try {
    const sql = await db();
    await sql.begin(async (tx) => {
      for (const u of upserts) {
        await tx`
          insert into public.item_prices (item_id, price) values (${u.item_id}, ${u.price})
          on conflict (item_id) do update set price = excluded.price, updated_at = now()`;
      }
      if (deletes.length) await tx`delete from public.item_prices where item_id in ${tx(deletes)}`;
    });
    return NextResponse.json({ prices: await loadPrices() });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "단가를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}
