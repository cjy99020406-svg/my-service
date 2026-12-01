// 본 서비스(/app) 고정 데이터. 근거 문서: service-prd.md "2. 기본 데이터"
// Phase 1은 데이터를 코드에 둔다. Phase 5에서 화면으로 관리하게 바꾼다.

export const BRANCHES = ["마곡점", "광진점", "서초점"] as const;
export type Branch = (typeof BRANCHES)[number];

export const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

export type Method = "app" | "web" | "sms" | "naver" | "unknown";

export type Vendor = {
  id: string;
  name: string;
  method: Method;
  methodLabel: string;
  link?: string;
  searchUrl?: string; // 검색 주소. {q} 자리에 품목 이름이 들어간다 (Phase 6)
};

export const VENDORS: Vendor[] = [
  { id: "cj", name: "CJ (온리원 푸드넷)", method: "app", methodLabel: "앱·웹", link: "https://onlyonefoodnetfo.ifresh.co.kr/login" },
  { id: "sikbom", name: "식봄", method: "app", methodLabel: "앱", link: "https://www.foodspring.co.kr" },
  { id: "innerpeace", name: "이너피스 (발주퀵)", method: "app", methodLabel: "발주퀵 앱" },
  { id: "sambupack", name: "삼부팩", method: "web", methodLabel: "앱·웹", link: "https://sbpack.kr/s?u=961" },
  { id: "athome045", name: "엣홈045", method: "naver", methodLabel: "네이버 결제" },
  { id: "internet-etc", name: "인터넷 기타", method: "unknown", methodLabel: "발주처 확인 필요" },
  { id: "coupang", name: "쿠팡", method: "web", methodLabel: "앱·웹", link: "https://www.coupang.com" },
  { id: "seryun", name: "세륜미트커머스", method: "sms", methodLabel: "문자" },
  { id: "choram", name: "초램 에프앤비", method: "sms", methodLabel: "문자" },
  { id: "happypack", name: "행복포장", method: "sms", methodLabel: "문자" },
  { id: "lotte", name: "롯데칠성", method: "sms", methodLabel: "문자" },
  { id: "oil", name: "식용유 업체", method: "sms", methodLabel: "문자" },
];
// 배민상회는 주문 품목이 아직 확인되지 않아 목록에서 빠져 있다 (service-prd.md 확인 필요).

export function vendorById(id: string): Vendor {
  const v = VENDORS.find((x) => x.id === id);
  if (!v) throw new Error(`unknown vendor: ${id}`);
  return v;
}

// 발주 그룹 = 화면의 한 묶음. 현장 발주 순서대로 정렬.
export type Group = {
  id: string;
  title: string;
  days: number[]; // 발주 가능 요일 (0=일 ~ 6=토)
  deadlineHour?: number; // 이 시각 이전 마감
  rule: string; // 규칙 한 줄
  dayNotes?: Record<number, string>; // 특정 요일 안내
};

export const GROUPS: Group[] = [
  {
    id: "cj",
    title: "CJ",
    days: [0, 1, 2, 3, 4, 5],
    deadlineHour: 17,
    rule: "일~금 · 17:00 이전 · D-2 품목은 2일 전 주문",
    dayNotes: { 5: "금요일 — 토·월 분량까지 함께 발주해요" },
  },
  {
    id: "sikbom",
    title: "식봄",
    days: [0, 1, 2, 3, 4, 5],
    deadlineHour: 16,
    rule: "일~금 · 16:00 이전 · D-2 품목은 수요일 주문",
    dayNotes: { 3: "수요일 — D-2 품목도 오늘 주문해요" },
  },
  {
    id: "innerpeace",
    title: "이너피스",
    days: [1, 2, 3, 4],
    deadlineHour: 19,
    rule: "월~목 · 19:00 이전",
    dayNotes: { 4: "목요일 — 금·토·일 사용량까지 함께 발주해요" },
  },
  {
    id: "internet",
    title: "인터넷 발주",
    days: [3],
    rule: "수요일 · 전부 D-2",
    dayNotes: { 3: "수요일 — 인터넷 발주 필수 확인" },
  },
  { id: "coupang", title: "쿠팡", days: [0, 1, 2, 3, 4, 5, 6], rule: "매일 · 필요할 때" },
  { id: "meat", title: "육류", days: [0, 1, 2, 3, 4], rule: "일~목" },
  { id: "pasta-box", title: "파스타용기", days: [0, 1, 2, 3, 4], rule: "일~목 · 일수+1" },
  { id: "drink", title: "음료", days: [0, 1, 2, 3, 4], rule: "일~목 · 넉넉하게 일수+2" },
  {
    id: "oil",
    title: "식용유",
    days: [2],
    rule: "화요일 · 폐유도 화요일 발주 → 수요일 입고",
    dayNotes: { 2: "화요일 — 식용유·폐유 발주하는 날" },
  },
];

export type Item = {
  id: string;
  name: string;
  group: string;
  vendor: string;
  zone?: string; // 보관 위치
  d2?: boolean;
  note?: string;
  unit?: string; // 발주 단위 (예: "kg", "박스"). 없으면 개수
  // 기간 한정: "only" = 이 기간에만 보임, "except" = 이 기간엔 숨김 (날짜는 YYYY-MM-DD, 양 끝 포함)
  period?: Period;
};

export type Period = { from: string; until: string; mode: "only" | "except" };

// 발주 날짜(YYYY-MM-DD)에 이 품목을 발주할 수 있는지
export function isActiveOn(it: Item, isoDate: string) {
  if (!it.period) return true;
  const inside = isoDate >= it.period.from && isoDate <= it.period.until;
  return it.period.mode === "only" ? inside : !inside;
}

// 짧게 정의하기 위한 도우미
function list(
  group: string,
  vendor: string,
  zone: string | undefined,
  names: (string | { name: string; id?: string; d2?: boolean; note?: string; period?: Period; unit?: string })[],
): Item[] {
  return names.map((n) => {
    const o = typeof n === "string" ? { name: n } : n;
    return { id: `${vendor}:${o.name}`, group, vendor, zone, ...o };
  });
}

const D2 = (name: string, note?: string) => ({ name, d2: true, note });

// 2026년 12월 한 달: 새우·베이컨은 CJ 대신 이너피스에서 발주
const DEC_2026 = { from: "2026-12-01", until: "2026-12-31" };

export const ITEMS: Item[] = [
  // CJ (온리원 푸드넷)
  ...list("cj", "cj", "주방 냉동", ["토마토소스", "봉골레", "치아바타", "게맛살"]),
  ...list("cj", "cj", "홀 냉장", [
    D2("샐러드"), "메추리알", "마늘쫑", "총알새송이", "방울토마토", "볶음김치", "루꼴라", "마늘", "갈릭치즈드레싱",
  ]),
  ...list("cj", "cj", "드라이 선반", [
    "굴소스", "올리브", "스위트콘", "홀그레인", "건파슬리", "고추기름", "혼다시", "다시다",
    D2("쯔란시즈닝"), D2("양고기시즈닝"), D2("투움바시즈닝"),
  ]),
  ...list("cj", "cj", "창고 냉동", [
    "볶음밥",
    { name: "베이컨", note: "12월엔 이너피스에서 발주", period: { ...DEC_2026, mode: "except" } },
    "냉동혼합채소",
    "치킨텐더",
    { name: "새우", note: "12월엔 이너피스에서 발주", period: { ...DEC_2026, mode: "except" } },
    "소세지",
  ]),
  ...list("cj", "cj", "홀", ["쌀", "양파", { name: "탄산수", note: "일화 초정탄산수 190ml 캔", unit: "박스" }]),

  // 식봄
  ...list("sikbom", "sikbom", undefined, [
    "마라소스", D2("레드페퍼"), D2("흑후추분말"), D2("홍게살"), D2("홍게살크림소스"),
    "냉동명란", "산초기름", "참맛기름", "들깨맛기름", "특란", "캐러멜라이징어니언",
  ]),

  // 이너피스 (발주퀵)
  ...list("innerpeace", "innerpeace", "홀 냉장 · 서초점 확인", ["갈릭디핑소스", "오리엔탈소스", "명란마요소스", "치폴레소스"]),
  ...list("innerpeace", "innerpeace", "드라이 선반", [
    "EV 올리브유", "파프리카시즈닝", "우스타소스", "맛소금",
    // 꽃소금: 원래 식봄 목록이었지만 이너피스에서 주문 (id는 그대로)
    { id: "sikbom:꽃소금", name: "꽃소금" }, "치킨스톡", "봉골레파우더", "백설탕", "피클캔", "할라피뇨", "양파후레이크",
    "케찹", "마요네즈", "올리브", "오레가노", "트러플오일",
  ]),
  ...list("innerpeace", "innerpeace", "창고 냉동", [
    "그라나빠다노", "앵커버터", "엔젤헤어", "뇨끼", "바질페스토",
    // id는 예전 "사세 윙/봉" 그대로 둔다 (단가·기록 연결 유지)
    { id: "innerpeace:사세 윙/봉", name: "사세 버팔로윙" }, "사세 봉", "치즈볼", "치즈스틱", "감자튀김(케이준)", "매쉬",
    // 12월 한정 (평소엔 CJ)
    { name: "베이컨", note: "12월 한정 · 평소엔 CJ", period: { ...DEC_2026, mode: "only" } },
    { name: "새우", note: "12월 한정 · 평소엔 CJ", period: { ...DEC_2026, mode: "only" } },
  ]),
  ...list("innerpeace", "innerpeace", "홀", [
    "쿠킹크림", "링귀니", "페투치네", { name: "오이피클", note: "일회용" }, "토닉워터",
    // 우유: CJ 품절 동안 이너피스(믈레코비타). 품절 풀리면 vendor/group을 "cj"로 바꾼다.
    { name: "우유", note: "믈레코비타 · CJ 품절 중, 풀리면 CJ로" },
  ]),

  // 인터넷 발주 (D-2, 수요일)
  ...list("internet", "sambupack", "삼부팩", [
    "포장봉투", "튀김봉투", "진공포장팩", "감튀용기/뚜껑", "ALA 박스/뚜껑", "ALA p-1 용기", "ALA p-3 용기", "opp 비닐", "ALA 포장봉지",
  ]),
  ...list("internet", "athome045", "엣홈045", ["마늘빵"]),
  ...list("internet", "internet-etc", "발주처 확인 필요", [
    { name: "숟포물", note: "품목명 확인 필요" }, "딱새우머리", "포스용지",
  ]),

  // 쿠팡
  ...list("coupang", "coupang", undefined, [
    "와사비", "들깨가루", "주방세제", "스펀지 수세미", "철수세미", "행주", "주방랩", "손세정제 리필용",
    "가위·집게·대나무젓가락·점화기", "부탄가스", "고무장갑", "라텍스 M", "라텍스 L", "비닐장갑",
    "분리수거 봉투 50L", "소분 비닐봉투", "테이프", "식기세척기 린스", "식기세척기 세제", "건전지류",
    "공용 물티슈", "주방 페이퍼타올", "락스", "화장실 락퐁", "홀 냅킨", "홀 물티슈", "가글", "종이컵",
    "두루마리 휴지", "홀 테이블 탑크린 플러스", "유리 세정제", "홀 머리고무끈", "앞치마", "갈릭파우더",
  ]),

  // 육류
  ...list("meat", "seryun", "세륜미트커머스", ["돈지방", "우사태", "우삼겹", "부채큐브", "부채커팅"].map((name) => ({ name, unit: "kg" }))),
  ...list("meat", "choram", "초램 에프앤비", [{ name: "양고기", unit: "kg" }]),

  // 파스타용기
  ...list("pasta-box", "happypack", undefined, [{ name: "파스타용기", note: "1박스 300개입 · 일수+1", unit: "박스" }]),

  // 음료
  ...list("drink", "lotte", undefined, ["펩시", "펩시제로", "칠성사이다", "칠성제로"].map((name) => ({ name, unit: "박스" }))),

  // 식용유
  ...list("oil", "oil", undefined, ["식용유"]),
];

// ---------- Phase 2: 발주 기록 ----------

// price: 저장 시점의 단가(원). 단가 기능 이전 기록이나 단가 미입력 품목은 없음.
// unit: 저장 시점의 발주 단위 (kg, 박스 등)
export type OrderLine = { id: string; name: string; vendor: string; qty: number; price?: number; unit?: string };

// 수량 + 단위 (예: "3kg", "2박스", 단위 없으면 "3")
export function qtyText(qty: number, unit?: string) {
  return `${qty}${unit ?? ""}`;
}

export type OrderRecord = {
  id: number;
  branch: Branch;
  orderDate: string; // YYYY-MM-DD
  items: OrderLine[];
  createdAt: string;
};

// 입력 중 수량을 저장하는 이 기기(localStorage) 키. 기록 화면의 "다시 담기"도 이 키에 쓴다.
export const STORAGE_KEY = "wooki-order-v1";

// ---------- Phase 3: 단가·비용 ----------

export type PriceMap = Record<string, number>; // itemId → 단가(원)

export const MAX_PRICE = 100_000_000;

export function won(n: number) {
  return `${Math.round(n).toLocaleString("ko-KR")}원`;
}

// 기록 한 건의 금액. 저장 시점 단가가 없으면 현재 단가로 계산하고, 그것도 없으면 빠진 품목으로 센다.
export function orderTotal(items: OrderLine[], prices: PriceMap) {
  let total = 0;
  let missing = 0;
  for (const l of items) {
    const p = l.price ?? prices[l.id];
    if (p === undefined) missing++;
    else total += p * l.qty;
  }
  return { total, missing };
}

// 처음 한 번 채워 넣는 기본 단가 (원, 발주 단위 1개당). 서버가 첫 실행 때 한 번만 넣고,
// 이후엔 단가 화면에서 바꾼 값이 우선한다. (2026-11-30 점장 제공)
export const DEFAULT_PRICES: Record<string, number> = {
  "happypack:파스타용기": 76_000, // 2박스 152,000원 → 1박스(300개입)
  "seryun:돈지방": 2_000,
  "seryun:우사태": 14_700,
  "seryun:우삼겹": 12_000,
  "seryun:부채큐브": 27_000, // 부채살
  "seryun:부채커팅": 27_000, // 부채살
};

// ---------- Phase 5: 품목·발주처·발주 묶음을 DB에서 관리 ----------
// 위의 VENDORS / GROUPS / ITEMS는 "처음 한 번 DB에 옮겨 넣는 기본값"이다.
// 이후로는 관리 화면에서 고친 DB 목록(Catalog)이 기준이다.

export type Catalog = { vendors: Vendor[]; groups: Group[]; items: Item[] };

export const DEFAULT_CATALOG: Catalog = { vendors: VENDORS, groups: GROUPS, items: ITEMS };

export const METHOD_OPTIONS: { value: Method; label: string }[] = [
  { value: "app", label: "앱" },
  { value: "web", label: "앱·웹" },
  { value: "sms", label: "문자 (문자 자동 작성)" },
  { value: "naver", label: "네이버 결제" },
  { value: "unknown", label: "확인 필요" },
];

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const isStr = (v: unknown, max: number, allowEmpty = false): v is string =>
  typeof v === "string" && v.length <= max && (allowEmpty || v.trim().length > 0);
const ID_RE = /^[^\n\r\t]{1,120}$/; // 기존 품목 id에는 띄어쓰기가 있다 (예: "innerpeace:EV 올리브유")

// 서버에서 저장 전에 검사한다. 문제가 있으면 한국어 오류 문장, 없으면 정리된 Catalog
export function validateCatalog(raw: unknown): { ok: true; catalog: Catalog } | { ok: false; error: string } {
  const r = raw as Partial<Catalog> | null;
  if (!r || !Array.isArray(r.vendors) || !Array.isArray(r.groups) || !Array.isArray(r.items))
    return { ok: false, error: "목록 형식이 올바르지 않아요." };
  if (r.items.length > 2000 || r.vendors.length > 200 || r.groups.length > 100)
    return { ok: false, error: "항목이 너무 많아요." };

  const vendors: Vendor[] = [];
  const vIds = new Set<string>();
  for (const v of r.vendors) {
    if (!v || !ID_RE.test(v.id) || vIds.has(v.id)) return { ok: false, error: "발주처 정보가 올바르지 않아요." };
    if (!isStr(v.name, 60)) return { ok: false, error: "발주처 이름을 넣어 주세요." };
    if (!METHOD_OPTIONS.some((m) => m.value === v.method)) return { ok: false, error: `${v.name}: 발주 방식을 골라 주세요.` };
    if (!isStr(v.methodLabel ?? "", 40, true)) return { ok: false, error: `${v.name}: 방식 메모가 너무 길어요.` };
    if (v.link && !(isStr(v.link, 500) && /^https?:\/\//.test(v.link)))
      return { ok: false, error: `${v.name}: 링크는 https:// 로 시작해야 해요.` };
    if (v.searchUrl && !(isStr(v.searchUrl, 500) && /^https?:\/\//.test(v.searchUrl) && v.searchUrl.includes("{q}")))
      return { ok: false, error: `${v.name}: 검색 주소는 https:// 로 시작하고 검색어 자리에 {q}가 있어야 해요.` };
    vIds.add(v.id);
    vendors.push({
      id: v.id,
      name: v.name.trim(),
      method: v.method,
      methodLabel: (v.methodLabel ?? "").trim() || METHOD_OPTIONS.find((m) => m.value === v.method)!.label,
      ...(v.link ? { link: v.link.trim() } : {}),
      ...(v.searchUrl ? { searchUrl: v.searchUrl.trim() } : {}),
    });
  }

  const groups: Group[] = [];
  const gIds = new Set<string>();
  for (const g of r.groups) {
    if (!g || !ID_RE.test(g.id) || gIds.has(g.id)) return { ok: false, error: "발주 묶음 정보가 올바르지 않아요." };
    if (!isStr(g.title, 40)) return { ok: false, error: "발주 묶음 이름을 넣어 주세요." };
    if (!Array.isArray(g.days) || g.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
      return { ok: false, error: `${g.title}: 요일이 올바르지 않아요.` };
    if (g.deadlineHour !== undefined && g.deadlineHour !== null && !(Number.isInteger(g.deadlineHour) && g.deadlineHour >= 1 && g.deadlineHour <= 24))
      return { ok: false, error: `${g.title}: 마감 시간이 올바르지 않아요.` };
    if (!isStr(g.rule ?? "", 120, true)) return { ok: false, error: `${g.title}: 규칙 문구가 너무 길어요.` };
    const dayNotes: Record<number, string> = {};
    for (const [k, v] of Object.entries(g.dayNotes ?? {})) {
      const d = Number(k);
      if (!Number.isInteger(d) || d < 0 || d > 6 || !isStr(v, 120, true)) return { ok: false, error: `${g.title}: 요일 안내가 올바르지 않아요.` };
      if (v.trim()) dayNotes[d] = v.trim();
    }
    gIds.add(g.id);
    groups.push({
      id: g.id,
      title: g.title.trim(),
      days: [...new Set(g.days)].sort((a, b) => a - b),
      ...(g.deadlineHour ? { deadlineHour: g.deadlineHour } : {}),
      rule: (g.rule ?? "").trim(),
      ...(Object.keys(dayNotes).length ? { dayNotes } : {}),
    });
  }

  const items: Item[] = [];
  const iIds = new Set<string>();
  for (const it of r.items) {
    if (!it || !ID_RE.test(it.id) || iIds.has(it.id)) return { ok: false, error: "품목 정보가 올바르지 않아요." };
    if (!isStr(it.name, 60)) return { ok: false, error: "품목 이름을 넣어 주세요." };
    if (!vIds.has(it.vendor)) return { ok: false, error: `${it.name}: 발주처를 골라 주세요.` };
    if (!gIds.has(it.group)) return { ok: false, error: `${it.name}: 발주 묶음을 골라 주세요.` };
    if (!isStr(it.zone ?? "", 40, true) || !isStr(it.note ?? "", 80, true) || !isStr(it.unit ?? "", 10, true))
      return { ok: false, error: `${it.name}: 보관 위치나 메모가 너무 길어요.` };
    let period: Period | undefined;
    if (it.period) {
      const p = it.period;
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRe.test(p.from) || !dateRe.test(p.until) || (p.mode !== "only" && p.mode !== "except"))
        return { ok: false, error: `${it.name}: 기간 설정이 올바르지 않아요.` };
      period = { from: p.from, until: p.until, mode: p.mode };
    }
    iIds.add(it.id);
    items.push({
      id: it.id,
      name: it.name.trim(),
      group: it.group,
      vendor: it.vendor,
      ...(it.zone?.trim() ? { zone: it.zone.trim() } : {}),
      ...(it.d2 ? { d2: true } : {}),
      ...(it.note?.trim() ? { note: it.note.trim() } : {}),
      ...(it.unit?.trim() ? { unit: it.unit.trim() } : {}),
      ...(period ? { period } : {}),
    });
  }
  return { ok: true, catalog: { vendors, groups, items } };
}

export function periodLabel(p: Period) {
  const f = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
  return p.mode === "only" ? `${f(p.from)}~${f(p.until)}만` : `${f(p.from)}~${f(p.until)} 제외`;
}

// 기록에 남은 발주처 id로 묶기. 지금 목록에 없는(삭제된) 발주처는 맨 뒤에 id 그대로 묶는다.
export function groupLinesByVendor<T extends { vendor: string }>(lines: T[], vendors: Vendor[]) {
  const known = vendors
    .map((v) => ({ vendor: v, lines: lines.filter((l) => l.vendor === v.id) }))
    .filter((x) => x.lines.length > 0);
  const knownIds = new Set(vendors.map((v) => v.id));
  const unknownIds = [...new Set(lines.filter((l) => !knownIds.has(l.vendor)).map((l) => l.vendor))];
  const unknown = unknownIds.map((id) => ({
    vendor: { id, name: vendors.length ? "삭제된 발주처" : "…", method: "unknown" as Method, methodLabel: "" },
    lines: lines.filter((l) => l.vendor === id),
  }));
  return [...known, ...unknown];
}

// ---------- Phase 6: CJ ↔ 식봄 가격 비교 ----------

// 서로 가격을 비교하는 발주처들. 이 중 하나에서 사는 품목은 다른 곳 가격을 따로 적어 둘 수 있다.
export const COMPARE_VENDORS = ["cj", "sikbom"];

// 품목별 다른 발주처 가격: { itemId: { vendorId: 원 } }
export type ComparePrices = Record<string, Record<string, number>>;

// 이 품목과 비교할 다른 발주처 id들
export function compareVendorsFor(vendor: string) {
  return COMPARE_VENDORS.includes(vendor) ? COMPARE_VENDORS.filter((v) => v !== vendor) : [];
}

// 지금 발주처보다 싼 다른 곳 (없으면 null). 둘 중 하나라도 가격이 없으면 비교하지 않는다.
export function cheaperAlternative(
  itemId: string,
  vendor: string,
  ownPrice: number | undefined,
  compare: ComparePrices,
): { vendor: string; price: number; save: number } | null {
  if (ownPrice === undefined) return null;
  let best: { vendor: string; price: number; save: number } | null = null;
  for (const v of compareVendorsFor(vendor)) {
    const p = compare[itemId]?.[v];
    if (p !== undefined && p < ownPrice && (!best || p < best.price)) best = { vendor: v, price: p, save: ownPrice - p };
  }
  return best;
}

// 품목 찾기 주소: 검색 주소가 있으면 그 주소, 없으면 null (링크를 열고 이름을 복사)
export function searchLink(v: Vendor | undefined, name: string) {
  return v?.searchUrl ? v.searchUrl.replace("{q}", encodeURIComponent(name)) : null;
}
