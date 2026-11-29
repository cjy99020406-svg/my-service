// 소개 페이지 (/). 근거 문서: info.md
// 주 버튼은 본 서비스(/app)가 05단계에서 만들어질 때 링크로 연결한다.

function ComingSoonButton() {
  return (
    <div className="flex flex-col items-start gap-2">
      <span
        aria-disabled="true"
        className="inline-flex items-center bg-accent text-on-accent rounded-[var(--radius)] px-5 py-3 font-semibold opacity-90 cursor-not-allowed"
      >
        오늘 발주 시작하기
      </span>
      <span className="text-sm text-muted">곧 열려요</span>
    </div>
  );
}

const problems = [
  {
    title: "앱 9개를 오가야 해요",
    body: "CJ(온리원 푸드넷), 식봄, 발주퀵, 엣홈045, 배민상회, 삼부팩, 쿠팡에 문자 발주까지. 발주할 때마다 앱을 열고 닫아요.",
  },
  {
    title: "요일·마감 규칙이 제각각이에요",
    body: "식봄은 4시 이전, D-2 품목은 수요일, 육류·음료는 일~목, 폐유는 화요일. 전부 머릿속과 종이에 있어요.",
  },
  {
    title: "빠뜨려도 모르고 지나가요",
    body: "종이 리스트를 보며 하다 보면 한두 개는 꼭 놓쳐요. 지점별로 얼마나 주문했는지도 한눈에 안 보여요.",
  },
];

function TodayPreview() {
  const rows = [
    { vendor: "식봄", note: "오늘 4시 마감", items: "레드페퍼 · 흑후추분말 · 홍게살 (D-2)", urgent: true },
    { vendor: "인터넷 발주", note: "D-2 · 수요일 확인", items: "포장봉투 · 진공포장팩 · 마늘빵", urgent: true },
    { vendor: "육류", note: "일~목", items: "우삼겹 · 부채큐브 · 돈지방", urgent: false },
    { vendor: "음료", note: "일수+2", items: "펩시 · 칠성사이다", urgent: false },
  ];
  return (
    <div className="bg-surface border border-line rounded-[var(--radius)] p-5">
      <p className="text-sm text-muted">수요일 · 마곡점</p>
      <p className="mt-1 font-bold">오늘 발주할 곳 4곳</p>
      <ul className="mt-4 divide-y divide-line">
        {rows.map((r) => (
          <li key={r.vendor} className="py-3 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">{r.vendor}</span>
              <span className={`text-sm ${r.urgent ? "text-accent font-semibold" : "text-muted"}`}>{r.note}</span>
            </div>
            <span className="text-sm text-muted break-keep">{r.items}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuantityPreview() {
  const rows = [
    { item: "홍게살", vendor: "식봄", qty: "2" },
    { item: "포장봉투", vendor: "인터넷", qty: "3" },
    { item: "우삼겹", vendor: "육류", qty: "5" },
    { item: "라텍스 장갑 M", vendor: "쿠팡", qty: "1" },
  ];
  return (
    <div className="bg-surface border border-line rounded-[var(--radius)] p-5">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted text-left">
            <th className="font-normal pb-2">품목</th>
            <th className="font-normal pb-2">발주처</th>
            <th className="font-normal pb-2 text-right">수량</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.item} className="border-t border-line">
              <td className="py-2.5">{r.item}</td>
              <td className="py-2.5 text-muted">{r.vendor}</td>
              <td className="py-2.5 text-right tabular-nums font-semibold">{r.qty}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-muted">→ 발주처 4곳으로 자동 정리</p>
    </div>
  );
}

function SmsPreview() {
  return (
    <div className="bg-surface border border-line rounded-[var(--radius)] p-5">
      <p className="text-sm text-muted">세륜미트커머스에 보낼 문자</p>
      <p className="mt-3 text-sm leading-relaxed whitespace-pre-line border border-line rounded-[var(--radius)] p-4 bg-bg">
        {"안녕하세요, 우기파스타 마곡점입니다.\n내일 입고로 발주 부탁드립니다.\n- 식용유 2통\n- 양고기 5kg\n감사합니다."}
      </p>
      <p className="mt-3 text-sm font-semibold text-accent">복사하기</p>
    </div>
  );
}

const features = [
  {
    title: "오늘 발주할 것을 먼저 알려줘요",
    body: "요일과 마감(D-2, 4시 이전)에 맞춰 오늘 주문해야 할 발주처와 품목을 보여줘요. 마감이 가까운 곳이 맨 위에 와요.",
    preview: <TodayPreview />,
  },
  {
    title: "수량은 한 화면에서 한 번에",
    body: "모든 품목 수량을 한곳에 적으면 발주처별로 자동으로 나눠줘요. 각 앱으로 바로 가는 링크도 함께 붙어요.",
    preview: <QuantityPreview />,
  },
  {
    title: "문자 발주는 복사만 하면 끝",
    body: "행복포장·세륜미트커머스처럼 문자로 주문하는 곳은 보낼 내용을 자동으로 만들어줘요.",
    preview: <SmsPreview />,
  },
];

const steps = [
  { title: "지점을 골라요", body: "오늘 주문할 발주처와 마감 시간이 바로 떠요." },
  { title: "수량을 적어요", body: "필요한 품목에 수량만 입력해요. 빠진 품목은 표시돼요." },
  { title: "보내요", body: "앱 링크로 이동해 주문하거나, 문자 내용을 복사해 보내요." },
];

export default function Home() {
  return (
    <main className="flex-1">
      {/* 상단 */}
      <header className="max-w-5xl mx-auto px-5 md:px-8 pt-6 flex items-center justify-between">
        <span className="font-bold">우기파스타 통합발주</span>
        <span className="text-sm text-muted">마곡 · 광진 · 서초점 점장님 전용</span>
      </header>

      {/* ① 헤드라인 */}
      <section className="max-w-5xl mx-auto px-5 md:px-8 py-16 md:py-24 grid gap-10 md:grid-cols-2 md:items-center">
        <div className="flex flex-col gap-6">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight break-keep leading-tight">
            오늘 뭘 주문해야 하는지, 앱이 먼저 알려줘요
          </h1>
          <p className="text-base leading-relaxed text-muted break-keep">
            흩어진 9곳의 발주처와 요일·마감 규칙을 한 화면에 모았어요. 우기파스타 3개 지점 점장님을 위한 통합 발주 도구예요.
          </p>
          <ComingSoonButton />
        </div>
        <TodayPreview />
      </section>

      {/* ② 문제 */}
      <section className="border-t border-line">
        <div className="max-w-5xl mx-auto px-5 md:px-8 py-16 md:py-24">
          <h2 className="text-2xl font-bold break-keep">지금 발주, 이래서 힘들어요</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {problems.map((p) => (
              <div key={p.title} className="bg-surface border border-line rounded-[var(--radius)] p-6">
                <h3 className="font-bold break-keep">{p.title}</h3>
                <p className="mt-2 text-sm text-muted leading-relaxed break-keep">{p.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ③ 핵심 기능 */}
      <section className="border-t border-line">
        <div className="max-w-5xl mx-auto px-5 md:px-8 py-16 md:py-24 flex flex-col gap-16">
          <h2 className="text-2xl font-bold break-keep">이렇게 달라져요</h2>
          {features.map((f) => (
            <div key={f.title} className="grid gap-6 md:grid-cols-2 md:items-center">
              <div>
                <h3 className="text-2xl font-bold break-keep">{f.title}</h3>
                <p className="mt-3 text-base leading-relaxed text-muted break-keep">{f.body}</p>
              </div>
              {f.preview}
            </div>
          ))}
          <div className="border-t border-line pt-8">
            <h3 className="font-bold">지점별 발주 기록도 한눈에</h3>
            <p className="mt-2 text-sm text-muted leading-relaxed break-keep">
              3개 지점이 언제 무엇을 얼마나 주문했는지 모아서 볼 수 있어요.
            </p>
          </div>
        </div>
      </section>

      {/* ④ 사용 방법 */}
      <section className="border-t border-line">
        <div className="max-w-5xl mx-auto px-5 md:px-8 py-16 md:py-24">
          <h2 className="text-2xl font-bold break-keep">쓰는 방법은 세 단계예요</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="border-t-2 border-ink pt-4">
                <p className="text-sm text-muted">{i + 1}단계</p>
                <p className="mt-1 font-bold">{s.title}</p>
                <p className="mt-2 text-sm text-muted leading-relaxed break-keep">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ⑤ 마지막 버튼 */}
      <section className="border-t border-line">
        <div className="max-w-5xl mx-auto px-5 md:px-8 py-16 md:py-24 flex flex-col gap-6">
          <h2 className="text-2xl font-bold break-keep">종이 리스트 대신, 오늘부터 한 화면으로</h2>
          <ComingSoonButton />
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 text-sm text-muted">우기파스타 통합발주</div>
      </footer>
    </main>
  );
}
