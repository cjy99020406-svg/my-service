import { NextResponse } from "next/server";
import { db } from "../../../lib/db";
import { MAX_PRICE, type Branch, type OrderLine } from "../../../app/data";

// 기록 단가 고치기 (변동 단가 — 거래명세서 받은 뒤 실제 금액으로)
// PATCH /api/orders/:id { prices: { [itemId]: 원 | null } }  null = 이 기록의 단가를 지움(현재 단가로 계산)

export const dynamic = "force-dynamic";

type Row = { id: string; branch: Branch; order_date: string; items: OrderLine[]; created_at: Date };

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "기록을 찾을 수 없어요." }, { status: 404 });

  const body = await req.json().catch(() => null);
  const input = body?.prices;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return NextResponse.json({ error: "단가 정보가 없어요." }, { status: 400 });
  }
  for (const v of Object.values(input as Record<string, unknown>)) {
    if (v !== null && !(typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_PRICE)) {
      return NextResponse.json({ error: "단가는 0 이상 숫자로 넣어 주세요." }, { status: 400 });
    }
  }
  const changes = input as Record<string, number | null>;

  try {
    const sql = await db();
    const row = await sql.begin(async (tx) => {
      const [cur] = await tx<Row[]>`select id, items from public.orders where id = ${id} for update`;
      if (!cur) return null;
      const items = cur.items.map((l) => {
        if (!(l.id in changes)) return l;
        const next = { ...l };
        const p = changes[l.id];
        if (p === null) delete next.price;
        else next.price = p;
        return next;
      });
      const [updated] = await tx<Row[]>`
        update public.orders set items = ${tx.json(items)} where id = ${id}
        returning id, branch, to_char(order_date, 'YYYY-MM-DD') as order_date, items, created_at`;
      return updated;
    });
    if (!row) return NextResponse.json({ error: "기록을 찾을 수 없어요." }, { status: 404 });
    return NextResponse.json({
      order: {
        id: Number(row.id),
        branch: row.branch,
        orderDate: row.order_date,
        items: row.items,
        createdAt: row.created_at.toISOString(),
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "단가를 고치지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}
