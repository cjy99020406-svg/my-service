import { db } from "./db";
import { DEFAULT_CATALOG, type Catalog } from "../app/data";

// 품목·발주처·발주 묶음 목록 (Phase 5). 한 줄짜리 표에 JSON으로 저장하고 version으로 동시 수정을 막는다.

export type StoredCatalog = { catalog: Catalog; version: number };

async function ensureTable() {
  const sql = await db();
  await sql`
    create table if not exists public.app_catalog (
      id integer primary key default 1 check (id = 1),
      data jsonb not null,
      version integer not null default 1,
      updated_at timestamptz not null default now()
    )`;
  await sql`alter table public.app_catalog enable row level security`;
  // 처음 한 번: 코드에 있던 기본 목록을 옮겨 넣는다
  await sql`insert into public.app_catalog (id, data) values (1, ${sql.json(DEFAULT_CATALOG)}) on conflict (id) do nothing`;
  return sql;
}

let ready: Promise<Awaited<ReturnType<typeof ensureTable>>> | undefined;
function getSql() {
  ready ??= ensureTable().catch((e) => {
    ready = undefined;
    throw e;
  });
  return ready;
}

export async function loadCatalog(): Promise<StoredCatalog> {
  const sql = await getSql();
  const [row] = await sql<{ data: Catalog; version: number }[]>`select data, version from public.app_catalog where id = 1`;
  return { catalog: row.data, version: row.version };
}

// baseVersion이 지금 저장된 version과 같을 때만 저장. 다르면 null (다른 기기에서 먼저 바꿈)
export async function saveCatalog(catalog: Catalog, baseVersion: number): Promise<StoredCatalog | null> {
  const sql = await getSql();
  const [row] = await sql<{ data: Catalog; version: number }[]>`
    update public.app_catalog set data = ${sql.json(catalog)}, version = version + 1, updated_at = now()
    where id = 1 and version = ${baseVersion}
    returning data, version`;
  return row ? { catalog: row.data, version: row.version } : null;
}
