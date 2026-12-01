import postgres from "postgres";
import { DEFAULT_PRICES } from "../app/data";

// Supabase Postgres 연결. 접속 정보(POSTGRES_URL)는 Vercel에 연결된 Supabase가 자동으로 넣어준다.
// 서버(route handler)에서만 쓴다. 클라이언트 코드에서 import 하지 않는다.

type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as { sql?: Sql; ready?: Promise<void> };

function getSql(): Sql {
  if (!globalForDb.sql) {
    const url = process.env.POSTGRES_URL;
    if (!url) throw new Error("POSTGRES_URL이 설정되지 않았어요 (Vercel에 Supabase가 연결돼 있는지 확인)");
    // Supabase pooler(트랜잭션 모드)는 prepared statement를 지원하지 않는다
    globalForDb.sql = postgres(url, { prepare: false, max: 3, idle_timeout: 20 });
  }
  return globalForDb.sql;
}

// 첫 요청 때 테이블을 만든다. RLS를 켜서 공개 API 키(anon)로는 이 표에 접근할 수 없게 한다.
async function ensureSchema(sql: Sql) {
  await sql`
    create table if not exists public.orders (
      id bigserial primary key,
      branch text not null,
      order_date date not null,
      items jsonb not null,
      created_at timestamptz not null default now()
    )
  `;
  await sql`alter table public.orders enable row level security`;
  await sql`create index if not exists orders_branch_date_idx on public.orders (branch, order_date desc)`;
  // Phase 3: 품목 단가 (세 지점 공통)
  await sql`
    create table if not exists public.item_prices (
      item_id text primary key,
      price integer not null check (price >= 0),
      updated_at timestamptz not null default now()
    )
  `;
  await sql`alter table public.item_prices enable row level security`;
  // 변동 단가: 시세에 따라 바뀌는 품목 표시. 단가 없이 표시만 할 수 있게 price는 비워둘 수 있다.
  await sql`alter table public.item_prices add column if not exists variable boolean not null default false`;
  await sql`alter table public.item_prices alter column price drop not null`;

  // Phase 6: 다른 발주처 가격 (CJ ↔ 식봄 비교)
  await sql`
    create table if not exists public.vendor_prices (
      item_id text not null,
      vendor_id text not null,
      price integer not null check (price >= 0),
      updated_at timestamptz not null default now(),
      primary key (item_id, vendor_id)
    )
  `;
  await sql`alter table public.vendor_prices enable row level security`;

  // 기본 단가: 표시(app_meta)가 없을 때 딱 한 번, 단가가 비어 있는 품목에만 넣는다.
  // 한 번 넣은 뒤엔 단가 화면에서 지우거나 바꿔도 다시 채우지 않는다.
  await sql`create table if not exists public.app_meta (key text primary key, value text)`;
  await sql`alter table public.app_meta enable row level security`;
  // 2026-12-01 서초점 CJ 푸드넷 주문내역에서 읽은 단가 (부가세 포함). 딱 한 번 넣는다(이미 있는 값도 이 값으로).
  await sql.begin(async (tx) => {
    const [done] = await tx`
      insert into public.app_meta (key, value) values ('seed_prices_cj_20261201', now()::text)
      on conflict (key) do nothing returning key`;
    if (!done) return;
    for (const [id, price] of Object.entries(CJ_PRICES_20261201)) {
      await tx`
        insert into public.item_prices (item_id, price) values (${id}, ${price})
        on conflict (item_id) do update set price = excluded.price, updated_at = now()`;
    }
  });

  await sql.begin(async (tx) => {
    const [done] = await tx`
      insert into public.app_meta (key, value) values ('seed_prices_v1', now()::text)
      on conflict (key) do nothing returning key`;
    if (!done) return; // 이미 넣었음
    for (const [id, price] of Object.entries(DEFAULT_PRICES)) {
      await tx`
        insert into public.item_prices (item_id, price) values (${id}, ${price})
        on conflict (item_id) do update set price = excluded.price, updated_at = now()
        where public.item_prices.price is null`;
    }
  });
}

export type PriceRow = { item_id: string; price: number | null; variable: boolean };

export async function loadPriceRows(): Promise<PriceRow[]> {
  const sql = await db();
  return sql<PriceRow[]>`select item_id, price, variable from public.item_prices`;
}

export async function loadPrices(): Promise<Record<string, number>> {
  const rows = await loadPriceRows();
  return Object.fromEntries(rows.filter((r) => r.price !== null).map((r) => [r.item_id, r.price as number]));
}

// 화면에 보낼 형태: { prices: {id: 원}, variable: [id...] }
export async function loadComparePrices(): Promise<Record<string, Record<string, number>>> {
  const sql = await db();
  const rows = await sql<{ item_id: string; vendor_id: string; price: number }[]>`
    select item_id, vendor_id, price from public.vendor_prices`;
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.item_id] ??= {})[r.vendor_id] = r.price;
  return out;
}

export async function loadPriceInfo() {
  const [rows, compare] = await Promise.all([loadPriceRows(), loadComparePrices()]);
  return {
    compare,
    prices: Object.fromEntries(rows.filter((r) => r.price !== null).map((r) => [r.item_id, r.price])),
    variable: rows.filter((r) => r.variable).map((r) => r.item_id),
  };
}

const CJ_PRICES_20261201: Record<string, number> = {
  "cj:토마토소스": 31_735, // 토마토파스타소스 5kg (126,940 ÷ 4)
  "cj:봉골레": 5_500, // 백합조개 1kg
  "cj:총알새송이": 3_660, // 2kg/BOX
  "cj:마늘": 13_180, // 깐마늘 1kg
  "cj:갈릭치즈드레싱": 6_050, // 1kg (30,250 ÷ 5)
  "cj:홀그레인": 9_130, // 르네 820g
  "cj:고추기름": 8_470, // 이츠웰 1.8L
  "cj:다시다": 13_750, // 이츠웰 쇠고기진한다시 2kg (27,500 ÷ 2)
  "cj:볶음밥": 11_902, // 한우물 야채볶음밥 3kg (35,706 ÷ 3)
  "cj:쌀": 64_930, // 신선담은쌀 20kg
  // 같은 날 두 번째 주문 확인 화면에서
  "cj:메추리알": 8_492, // 이츠웰 깐메추리알 1kg/PAC (16,984 ÷ 2)
  "cj:루꼴라": 11_770, // 와일드루꼴라 1kg/BOX
  "cj:새우": 14_300, // 생칵테일새우 900g
  "cj:탄산수": 10_230, // 일화 초정탄산수 190ml 1박스
};

export async function db(): Promise<Sql> {
  const sql = getSql();
  if (!globalForDb.ready) {
    globalForDb.ready = ensureSchema(sql).catch((e) => {
      globalForDb.ready = undefined;
      throw e;
    });
  }
  await globalForDb.ready;
  return sql;
}
