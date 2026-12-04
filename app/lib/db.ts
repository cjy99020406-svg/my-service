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

  // 2026-12-04 롯데칠성 거래명세표 (출고가는 부가세 별도 → ×1.1)
  await sql.begin(async (tx) => {
    const [done] = await tx`
      insert into public.app_meta (key, value) values ('seed_prices_lotte_20261204', now()::text)
      on conflict (key) do nothing returning key`;
    if (!done) return;
    for (const [id, price] of Object.entries(LOTTE_PRICES_20261204)) {
      await tx`
        insert into public.item_prices (item_id, price) values (${id}, ${price})
        on conflict (item_id) do update set price = excluded.price, updated_at = now()`;
    }
  });

  // 2026-12-01 식봄 주문내역에서 읽은 단가 (seed_prices_sikbom_* 키를 바꾸면 다시 한 번 들어간다)
  await sql.begin(async (tx) => {
    const [done] = await tx`
      insert into public.app_meta (key, value) values ('seed_prices_sikbom_20261201', now()::text)
      on conflict (key) do nothing returning key`;
    if (!done) return;
    for (const [id, price] of Object.entries(SIKBOM_PRICES_20261201)) {
      await tx`
        insert into public.item_prices (item_id, price) values (${id}, ${price})
        on conflict (item_id) do update set price = excluded.price, updated_at = now()`;
    }
    // CJ 품목을 식봄에서 샀을 때 가격 (비교용)
    for (const [id, price] of Object.entries(SIKBOM_COMPARE_20261201)) {
      await tx`
        insert into public.vendor_prices (item_id, vendor_id, price) values (${id}, 'sikbom', ${price})
        on conflict (item_id, vendor_id) do update set price = excluded.price, updated_at = now()`;
    }
  });

  await sql.begin(async (tx) => {
    const [done] = await tx`
      insert into public.app_meta (key, value) values ('seed_prices_innerpeace_20261201', now()::text)
      on conflict (key) do nothing returning key`;
    if (!done) return;
    for (const [id, price] of Object.entries(INNERPEACE_PRICES_20261201)) {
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

// 출처: 서초점 CJ 푸드넷 주문내역·주문 확인 화면·즐겨찾기 목록 (2026-12-01). 즐겨찾기 표시가가 최신이라 그 값을 우선.
const CJ_PRICES_20261201: Record<string, number> = {
  "cj:토마토소스": 31_735, // 토마토파스타소스 5kg (126,940 ÷ 4)
  "cj:봉골레": 4_980, // 백합조개 1kg (주문 때 5,500 → 즐겨찾기 4,980)
  "cj:총알새송이": 4_980, // 2kg/BOX (주문 때 3,660 → 즐겨찾기 4,980)
  "cj:마늘": 13_180, // 깐마늘 1kg
  "cj:갈릭치즈드레싱": 6_050, // 오뚜기 1kg
  "cj:홀그레인": 9_130, // 르네 820g
  "cj:고추기름": 8_470, // 이츠웰 1.8L
  "cj:다시다": 13_750, // 이츠웰 쇠고기진한다시 2kg
  "cj:볶음밥": 11_902, // 한우물 야채볶음밥 3kg
  "cj:쌀": 64_930, // 신선담은쌀 20kg
  "cj:메추리알": 8_492, // 이츠웰 깐메추리알 1kg/PAC
  "cj:루꼴라": 11_770, // 와일드루꼴라 1kg/BOX
  "cj:새우": 14_300, // 생칵테일새우 900g
  "cj:탄산수": 10_230, // 일화 초정탄산수 190ml 1박스
  "cj:베이컨": 6_700, // 슈가데일 저염베이컨 453g
  "cj:소세지": 5_742, // 크레잇 그릴후랑크 660g
  "cj:치아바타": 4_389, // 구스에프앤비 화이트치아바타 400g(5개입)
  "cj:건파슬리": 6_000, // 신영 파슬리후레이크 200g
  "cj:치킨텐더": 9_570, // 맘스터치 시그니처치킨텐더 1kg
  "cj:볶음김치": 21_219, // 반찬단지 볶음김치 3kg
  "cj:방울토마토": 8_720, // 대추방울토마토 1kg
  "cj:마늘쫑": 3_060, // 마늘쫑 800g
  "cj:올리브": 15_092, // 엑셀렌시아 블랙 슬라이스 3kg
  "cj:굴소스": 7_700, // 이츠웰 굴소스 2.1kg
  "cj:냉동혼합채소": 5_027, // 이지쿡 컨트리믹스 1kg
  "cj:쯔란시즈닝": 14_520, // 쯔란시즈닝파우더 1kg
  "cj:양고기시즈닝": 22_121, // 양꼬치시즈닝분말 1kg
  "cj:투움바시즈닝": 15_895, // 투움바소스분말 1kg
  "cj:양파": 2_700, // 깐양파 1kg
  "cj:스위트콘": 4_862, // 스위트콘(샐러리아용) 2.95kg
  "cj:샐러드": 8_250, // 점장 제공
  "cj:혼다시": 20_680, // 점장 제공
  "cj:게맛살": 6_567, // 점장 제공
};

// 2026-12-04 롯데칠성 거래명세표, 1박스(24캔) 출고가 + 부가세 10%
const LOTTE_PRICES_20261204: Record<string, number> = {
  "lotte:칠성사이다": 22_550, // 칠성사이다 355ml 캔 출고가 20,500
  "lotte:펩시": 20_240, // 펩시콜라 355 캔 출고가 18,400
  "lotte:펩시제로": 20_240, // 펩시제로 라임향 355 캔 출고가 18,400
};

// 2026-12-01 식봄 주문내역 (다봄푸드)
const SIKBOM_PRICES_20261201: Record<string, number> = {
  "sikbom:마라소스": 11_010, // 고추명가 마라탕소스 1kg (22,020 ÷ 2)
  "sikbom:특란": 5_980, // 특란 30입 1판 (89,700 ÷ 15판). 이전 주문은 6,400원 (64,000 ÷ 10판)
  "sikbom:참맛기름": 8_430, // 새봄 참맛기름 1.8L
  "sikbom:홍게살": 11_200, // 국산가공 홍게살 700g (33,600 ÷ 3) — 벌크푸드
  "sikbom:들깨맛기름": 9_450, // 한식품 들깨맛기름 1.8L
  "sikbom:산초기름": 13_610, // 천미방 산초기름 1.5L
  "sikbom:냉동명란": 15_680, // 명란 파지 1kg (47,040 ÷ 3)
  "sikbom:캐러멜라이징어니언": 7_940, // 산들네이처 카라멜라이즈드어니언 500g (119,100 ÷ 15) — 푸드팡
  "sikbom:레드페퍼": 8_400, // 미드미 크러쉬드 레드페퍼 340g (100,800 ÷ 12) — 다봄푸드 택배
  "sikbom:흑후추분말": 12_460, // 딜리셔스마켓 흑후추분말(굵은후추) 380g (62,300 ÷ 5)
};
const SIKBOM_COMPARE_20261201: Record<string, number> = {
  "cj:고추기름": 7_970, // 한식품 고추맛기름 1.8L (15,940 ÷ 2) — CJ 이츠웰 8,470원
};

// 2026-12-01 점장 제공 이너피스(발주퀵) 단가
const INNERPEACE_PRICES_20261201: Record<string, number> = {
  "innerpeace:백설탕": 5_300,
  "innerpeace:오이피클": 36_850, // 일회용
  "innerpeace:피클캔": 5_200, // 오이피클 슬라이스
  "innerpeace:뇨끼": 6_500,
  "innerpeace:쿠킹크림": 4_250, // 밀락
  "innerpeace:우유": 1_650, // 멸균우유
  "innerpeace:새우": 13_300, // 탈각새우 (12월 한정)
  "innerpeace:베이컨": 6_200, // 12월 한정
  "innerpeace:치킨스톡": 17_500, // 치킨파우더
  "innerpeace:봉골레파우더": 22_500,
  "innerpeace:그라나빠다노": 30_000, // 파우더
  "innerpeace:앵커버터": 6_350,
  "innerpeace:엔젤헤어": 22_500, // MC 55
  "innerpeace:사세 윙/봉": 15_500, // 사세 버팔로윙
  "innerpeace:사세 봉": 11_900,
  "innerpeace:페투치네": 1_990,
  "innerpeace:치즈볼": 8_900,
  "innerpeace:치즈스틱": 14_000, // 칠리스
  "innerpeace:우스타소스": 4_140,
  "innerpeace:링귀니": 1_450,
  "innerpeace:명란마요소스": 15_300,
  "innerpeace:감자튀김(케이준)": 9_100,
  "innerpeace:할라피뇨": 6_490,
  "innerpeace:바질페스토": 18_000,
  "innerpeace:EV 올리브유": 52_000,
  "innerpeace:양파후레이크": 4_000,
  "innerpeace:치폴레소스": 7_150,
  "innerpeace:토닉워터": 19_000,
  "innerpeace:매쉬": 6_200,
  "innerpeace:맛소금": 3_410,
  "sikbom:꽃소금": 4_000, // 이너피스에서 주문 (품목 id는 예전 식봄 그대로)
  "innerpeace:케찹": 6_270,
  "innerpeace:마요네즈": 14_500,
  "innerpeace:오리엔탈소스": 8_150, // 오리엔탈드레싱
  "innerpeace:갈릭디핑소스": 9_000,
  "innerpeace:올리브": 13_200,
  "innerpeace:파프리카시즈닝": 7_900, // 파프리카파우더
  "innerpeace:오레가노": 4_400,
  "innerpeace:트러플오일": 25_900,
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
