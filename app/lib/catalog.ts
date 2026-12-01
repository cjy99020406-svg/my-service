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
  await applyPatches(sql);
  return sql;
}

// 이미 저장된 목록에 딱 한 번만 적용하는 수정 (app_meta에 적용 표시를 남긴다)
const PATCHES: { key: string; apply: (c: Catalog) => Catalog }[] = [
  {
    // 2026-11-30 점장 요청: 롯데칠성도 문자 발주
    key: "patch_lotte_sms_v1",
    apply: (c) => ({
      ...c,
      vendors: c.vendors.map((v) => (v.id === "lotte" ? { ...v, method: "sms", methodLabel: "문자" } : v)),
    }),
  },
  {
    // 2026-11-30 점장 요청: 고기는 kg, 음료·파스타용기는 박스 단위로 주문
    key: "patch_units_v1",
    apply: (c) => ({
      ...c,
      items: c.items.map((it) =>
        it.unit
          ? it
          : it.group === "meat"
            ? { ...it, unit: "kg" }
            : it.group === "drink" || it.group === "pasta-box"
              ? { ...it, unit: "박스" }
              : it,
      ),
    }),
  },
  {
    // 2026-12-01 점장 제공: CJ 온리원 푸드넷 웹 주소 (이미 링크를 넣었으면 그대로 둔다)
    key: "patch_cj_link_v1",
    apply: (c) => ({
      ...c,
      vendors: c.vendors.map((v) =>
        v.id === "cj" && !v.link
          ? { ...v, link: "https://onlyonefoodnetfo.ifresh.co.kr/login", methodLabel: "앱·웹" }
          : v,
      ),
    }),
  },
  {
    // 2026-12-01 점장 요청: CJ에서 주문하는 탄산수 추가 (CJ '홀' 품목 뒤에)
    key: "patch_add_sparkling_water_v1",
    apply: (c) => {
      if (c.items.some((it) => it.id === "cj:탄산수")) return c;
      const item = { id: "cj:탄산수", name: "탄산수", group: "cj", vendor: "cj", zone: "홀", note: "일화 초정탄산수 190ml 캔", unit: "박스" };
      let at = -1;
      c.items.forEach((it, i) => it.group === "cj" && (at = i));
      const items = [...c.items];
      items.splice(at === -1 ? items.length : at + 1, 0, item);
      return { ...c, items };
    },
  },
  {
    // 2026-12-01 점장 제공 이너피스 단가 목록에 맞춰: 윙/봉 나누기, 새 품목 추가
    key: "patch_innerpeace_items_v1",
    apply: (c) => {
      let items = c.items.map((it) =>
        it.id === "innerpeace:사세 윙/봉" ? { ...it, name: "사세 버팔로윙" } : it.id === "innerpeace:오이피클" && !it.note ? { ...it, note: "일회용" } : it,
      );
      const add = (id: string, name: string, zone: string, after: string) => {
        if (items.some((it) => it.id === id)) return;
        const at = items.findIndex((it) => it.id === after);
        const item = { id, name, group: "innerpeace", vendor: "innerpeace", zone };
        items = at === -1 ? [...items, item] : [...items.slice(0, at + 1), item, ...items.slice(at + 1)];
      };
      add("innerpeace:사세 봉", "사세 봉", "창고 냉동", "innerpeace:사세 윙/봉");
      add("innerpeace:트러플오일", "트러플오일", "드라이 선반", "innerpeace:양파후레이크");
      add("innerpeace:오레가노", "오레가노", "드라이 선반", "innerpeace:양파후레이크");
      add("innerpeace:올리브", "올리브", "드라이 선반", "innerpeace:양파후레이크");
      add("innerpeace:마요네즈", "마요네즈", "드라이 선반", "innerpeace:양파후레이크");
      add("innerpeace:케찹", "케찹", "드라이 선반", "innerpeace:양파후레이크");
      add("innerpeace:토닉워터", "토닉워터", "홀", "innerpeace:오이피클");
      return { ...c, items };
    },
  },
  {
    // 2026-12-01 점장: 꽃소금은 이너피스에서 주문 (id는 그대로, 맛소금 뒤로 옮김)
    key: "patch_flower_salt_innerpeace_v1",
    apply: (c) => {
      const it = c.items.find((x) => x.id === "sikbom:꽃소금");
      if (!it || it.vendor === "innerpeace") return c;
      const moved = { ...it, vendor: "innerpeace", group: "innerpeace", zone: "드라이 선반" };
      const rest = c.items.filter((x) => x.id !== it.id);
      const at = rest.findIndex((x) => x.id === "innerpeace:맛소금");
      const items = at === -1 ? [...rest, moved] : [...rest.slice(0, at + 1), moved, ...rest.slice(at + 1)];
      return { ...c, items };
    },
  },
];

async function applyPatches(sql: Awaited<ReturnType<typeof db>>) {
  for (const p of PATCHES) {
    await sql.begin(async (tx) => {
      const [mark] = await tx`
        insert into public.app_meta (key, value) values (${p.key}, now()::text)
        on conflict (key) do nothing returning key`;
      if (!mark) return; // 이미 적용함
      const [row] = await tx<{ data: Catalog }[]>`select data from public.app_catalog where id = 1 for update`;
      await tx`
        update public.app_catalog set data = ${tx.json(p.apply(row.data))}, version = version + 1, updated_at = now()
        where id = 1`;
    });
  }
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
