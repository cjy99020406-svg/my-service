import postgres from "postgres";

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
}

export async function loadPrices(): Promise<Record<string, number>> {
  const sql = await db();
  const rows = await sql<{ item_id: string; price: number }[]>`select item_id, price from public.item_prices`;
  return Object.fromEntries(rows.map((r) => [r.item_id, r.price]));
}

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
