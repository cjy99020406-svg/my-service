import { NextResponse } from "next/server";
import { db, loadPrices } from "../../lib/db";
import { BRANCHES, type Branch, type OrderLine } from "../../app/data";

// 월별 비용 API (service-prd.md Phase 3)
// GET /api/costs?month=2026-11
// → 지점별 합계, 지점별·발주처별 합계, 단가 없는 품목 목록

export const dynamic = "force-dynamic";

type Bucket = { total: number; orders: number; vendors: Record<string, number> };

export async function GET(req: Request) {
  const month = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return NextResponse.json({ error: "월 형식이 올바르지 않아요." }, { status: 400 });
  }
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const end = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;

  try {
    const sql = await db();
    const [rows, prices] = await Promise.all([
      sql<{ branch: Branch; items: OrderLine[] }[]>`
        select branch, items from public.orders where order_date >= ${start} and order_date < ${end}`,
      loadPrices(),
    ]);

    const empty = (): Bucket => ({ total: 0, orders: 0, vendors: {} });
    const branches = Object.fromEntries(BRANCHES.map((b) => [b, empty()])) as Record<Branch, Bucket>;
    const missing = new Map<string, string>(); // itemId → name

    for (const r of rows) {
      const bucket = branches[r.branch];
      if (!bucket) continue;
      bucket.orders++;
      for (const l of r.items) {
        const p = l.price ?? prices[l.id];
        if (p === undefined) {
          missing.set(l.id, l.name);
          continue;
        }
        const amount = p * l.qty;
        bucket.total += amount;
        bucket.vendors[l.vendor] = (bucket.vendors[l.vendor] ?? 0) + amount;
      }
    }

    return NextResponse.json({
      month,
      branches,
      missing: [...missing].map(([id, name]) => ({ id, name })),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "비용을 불러오지 못했어요." }, { status: 500 });
  }
}
