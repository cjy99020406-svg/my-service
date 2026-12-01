import { NextResponse } from "next/server";
import { db, loadPriceInfo, loadPriceRows } from "../../lib/db";
import { loadCatalog } from "../../lib/catalog";
import { MAX_PRICE, compareVendorsFor } from "../../app/data";

// 품목 단가 API (service-prd.md Phase 3) — 세 지점 공통
// GET → { prices: { [itemId]: 원 }, variable: [itemId...] }
// PUT { prices?: { [itemId]: 원 | null }, variable?: { [itemId]: boolean },
//       compare?: { [itemId]: { [vendorId]: 원 | null } } }   ← Phase 6: CJ↔식봄 다른 곳 가격
//     price null = 단가 지움, variable = 변동 단가 표시

export const dynamic = "force-dynamic";


export async function GET() {
  try {
    return NextResponse.json(await loadPriceInfo());
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "단가를 불러오지 못했어요." }, { status: 500 });
  }
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const priceIn = body?.prices ?? {};
  const variableIn = body?.variable ?? {};
  if (!isObj(priceIn) || !isObj(variableIn)) {
    return NextResponse.json({ error: "단가 정보가 없어요." }, { status: 400 });
  }

  let ITEM_IDS: Set<string>;
  let ITEM_VENDOR: Map<string, string>;
  try {
    const items = (await loadCatalog()).catalog.items;
    ITEM_IDS = new Set(items.map((it) => it.id));
    ITEM_VENDOR = new Map(items.map((it) => [it.id, it.vendor]));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "단가를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
  const priceChanges = new Map<string, number | null>();
  for (const [id, raw] of Object.entries(priceIn)) {
    if (!ITEM_IDS.has(id)) continue;
    if (raw === null) priceChanges.set(id, null);
    else if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= MAX_PRICE) priceChanges.set(id, raw);
    else return NextResponse.json({ error: "단가는 0 이상 숫자로 넣어 주세요." }, { status: 400 });
  }
  // 다른 발주처 가격 (그 품목의 비교 대상 발주처만 받는다)
  const compareIn = body?.compare ?? {};
  if (!isObj(compareIn)) return NextResponse.json({ error: "가격 정보가 올바르지 않아요." }, { status: 400 });
  const compareChanges: { item: string; vendor: string; price: number | null }[] = [];
  for (const [id, byVendor] of Object.entries(compareIn)) {
    if (!ITEM_IDS.has(id) || !isObj(byVendor)) continue;
    const allowed = compareVendorsFor(ITEM_VENDOR.get(id) ?? "");
    for (const [vendor, raw] of Object.entries(byVendor)) {
      if (!allowed.includes(vendor)) continue;
      if (raw === null) compareChanges.push({ item: id, vendor, price: null });
      else if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= MAX_PRICE)
        compareChanges.push({ item: id, vendor, price: raw });
      else return NextResponse.json({ error: "단가는 0 이상 숫자로 넣어 주세요." }, { status: 400 });
    }
  }
  const variableChanges = new Map<string, boolean>();
  for (const [id, raw] of Object.entries(variableIn)) {
    if (ITEM_IDS.has(id) && typeof raw === "boolean") variableChanges.set(id, raw);
  }

  try {
    const current = new Map((await loadPriceRows()).map((r) => [r.item_id, r]));
    const touched = new Set([...priceChanges.keys(), ...variableChanges.keys()]);
    const sql = await db();
    await sql.begin(async (tx) => {
      for (const id of touched) {
        const cur = current.get(id);
        const price = priceChanges.has(id) ? priceChanges.get(id)! : (cur?.price ?? null);
        const variable = variableChanges.has(id) ? variableChanges.get(id)! : (cur?.variable ?? false);
        if (price === null && !variable) {
          await tx`delete from public.item_prices where item_id = ${id}`;
        } else {
          await tx`
            insert into public.item_prices (item_id, price, variable) values (${id}, ${price}, ${variable})
            on conflict (item_id) do update
              set price = excluded.price, variable = excluded.variable, updated_at = now()`;
        }
      }
      for (const c of compareChanges) {
        if (c.price === null) {
          await tx`delete from public.vendor_prices where item_id = ${c.item} and vendor_id = ${c.vendor}`;
        } else {
          await tx`
            insert into public.vendor_prices (item_id, vendor_id, price) values (${c.item}, ${c.vendor}, ${c.price})
            on conflict (item_id, vendor_id) do update set price = excluded.price, updated_at = now()`;
        }
      }
    });
    return NextResponse.json(await loadPriceInfo());
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "단가를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}
