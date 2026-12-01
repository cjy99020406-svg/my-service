"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AppHeader from "./AppHeader";
import { CatalogLoading } from "./CatalogGate";
import { useCatalog } from "./useCatalog";
import { usePrices } from "./usePrices";
import {
  BRANCHES,
  DAY_NAMES,
  isActiveOn,
  COMPARE_VENDORS,
  compareVendorsFor,
  searchLink,
  STORAGE_KEY,
  orderTotal,
  qtyText,
  won,
  type Branch,
  type Catalog,
  type Group,
  type Item,
  type OrderLine,
} from "./data";



// price: 변동 단가 품목에 이번 발주용으로 넣은 단가
// via: 이번 발주에서만 더 싼 다른 발주처로 옮긴 품목 (Phase 6)
type Saved = {
  branch: Branch;
  qty: Record<string, number>;
  price?: Record<string, number>;
  via?: Record<string, string>;
};

function loadSaved(): Saved {
  const empty: Saved = { branch: "마곡점", qty: {}, price: {}, via: {} };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const saved = JSON.parse(raw) as Partial<Saved>;
    return {
      branch: saved.branch && BRANCHES.includes(saved.branch) ? saved.branch : empty.branch,
      qty: saved.qty && typeof saved.qty === "object" ? saved.qty : {},
      price: saved.price && typeof saved.price === "object" ? saved.price : {},
      via: saved.via && typeof saved.via === "object" ? saved.via : {},
    };
  } catch {
    return empty;
  }
}

function normalize(t: string) {
  return t.replace(/\s+/g, "").toLowerCase();
}

// ---------- 날짜·마감 계산 ----------

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function toIsoDate(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function formatDate(d: Date) {
  return `${d.getMonth() + 1}/${d.getDate()}(${DAY_NAMES[d.getDay()]})`;
}

function daysLabel(days: number[]) {
  if (days.length === 7) return "매일";
  return days.map((d) => DAY_NAMES[d]).join("·");
}

function deadlineText(group: Group, now: Date, isRealToday: boolean) {
  if (group.deadlineHour === undefined) return null;
  const label = `${group.deadlineHour}:00 마감`;
  if (!isRealToday) return { text: label, urgent: false, passed: false };
  const end = new Date(now);
  end.setHours(group.deadlineHour, 0, 0, 0);
  const diff = end.getTime() - now.getTime();
  if (diff <= 0) return { text: `${label} 지남`, urgent: false, passed: true };
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const left = h > 0 ? `${h}시간 ${m}분 남음` : `${m}분 남음`;
  return { text: `${label} · ${left}`, urgent: h < 2, passed: false };
}

// ---------- 문자 만들기 ----------

function buildSms(branch: Branch, date: Date, lines: { name: string; qty: number; unit?: string }[]) {
  return [
    `안녕하세요, 우기파스타 ${branch}입니다.`,
    `${formatDate(date)} 발주 부탁드립니다.`,
    ...lines.map((l) => `- ${l.name} ${qtyText(l.qty, l.unit)}`),
    "감사합니다.",
  ].join("\n");
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // http 환경 등 clipboard API가 막힌 경우
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  }
}

// ---------- 화면 ----------

export default function OrderApp() {
  const { catalog, error } = useCatalog();
  if (!catalog) {
    return (
      <main className="flex-1">
        <AppHeader />
        <CatalogLoading error={error} />
      </main>
    );
  }
  return <OrderView catalog={catalog} />;
}

function OrderView({ catalog }: { catalog: Catalog }) {
  // 품목·발주처·발주 묶음은 관리 화면에서 고친 DB 목록을 쓴다
  const { groups: GROUPS, items: ITEMS, vendors: VENDORS } = catalog;
  const [initial] = useState(loadSaved);
  const [branch, setBranch] = useState<Branch>(initial.branch);
  const [qty, setQty] = useState<Record<string, number>>(initial.qty);
  const [priceOverride, setPriceOverride] = useState<Record<string, number>>(initial.price ?? {});
  const [via, setVia] = useState<Record<string, string>>(initial.via ?? {});
  const [now, setNow] = useState<Date>(() => new Date());
  const [dayOverride, setDayOverride] = useState<number | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [onlyEntered, setOnlyEntered] = useState(false);
  const { prices: savedPrices, variable, compare } = usePrices();
  // 예상 금액에 쓰는 단가: 변동 단가 품목은 이번에 넣은 값 우선
  const prices = useMemo(() => {
    const p = { ...savedPrices };
    for (const [id, v] of Object.entries(priceOverride)) if (variable.has(id)) p[id] = v;
    return p;
  }, [savedPrices, variable, priceOverride]);
  const setItemPrice = (id: string, text: string) => {
    const t = text.replace(/[^\d]/g, "");
    setPriceOverride((prev) => {
      const next = { ...prev };
      if (t === "") delete next[id];
      else next[id] = Math.min(Number(t), 100_000_000);
      return next;
    });
  };
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // 1분마다 현재 시각 갱신 (마감 남은 시간)
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // 바뀔 때마다 저장
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ branch, qty, price: priceOverride, via } satisfies Saved));
    } catch {
      // 무시
    }
  }, [branch, qty, priceOverride, via]);

  const realDay = now.getDay();
  const day = dayOverride ?? realDay;
  const isRealToday = dayOverride === null || dayOverride === realDay;
  // 문자에 들어갈 날짜: 고른 요일이 오늘 이후 가장 가까운 날
  const orderDate = addDays(now, (day - realDay + 7) % 7);

  const todayGroups = GROUPS.filter((g) => g.days.includes(day));
  const otherGroups = GROUPS.filter((g) => !g.days.includes(day));

  const setItemQty = (id: string, value: number) => {
    setQty((prev) => {
      const next = { ...prev };
      const v = Math.max(0, Math.min(999, Math.floor(value || 0)));
      if (v === 0) delete next[id];
      else next[id] = v;
      return next;
    });
  };

  // 이 발주 날짜에 발주할 수 있는 품목 (기간 한정 품목 반영)
  const isoOrderDate = toIsoDate(orderDate);
  const activeItems = ITEMS.filter((it) => isActiveOn(it, isoOrderDate));
  const entered = activeItems.filter((it) => (qty[it.id] ?? 0) > 0);

  // Phase 6: CJ↔식봄 중 이번 발주에서 옮긴 곳 (그곳 가격이 있을 때만 유효)
  const vendorOf = (it: Item) => {
    const to = via[it.id];
    return to && compareVendorsFor(it.vendor).includes(to) && compare[it.id]?.[to] !== undefined ? to : it.vendor;
  };
  // 이 품목을 발주처별로 살 때 가격 { vendorId: 원 }
  const priceOptions = (it: Item): Record<string, number> => {
    const out: Record<string, number> = { ...(compare[it.id] ?? {}) };
    if (prices[it.id] !== undefined) out[it.vendor] = prices[it.id];
    return out;
  };
  const byVendor = VENDORS.map((v) => ({
    vendor: v,
    lines: entered
      .filter((it) => vendorOf(it) === v.id)
      .map((it) => {
        const moved = vendorOf(it) !== it.vendor;
        const opts = priceOptions(it);
        const here = opts[v.id];
        // 더 싼 다른 곳
        let cheaper: { vendor: string; save: number } | null = null;
        if (here !== undefined && COMPARE_VENDORS.includes(v.id)) {
          for (const [ov, p] of Object.entries(opts)) {
            if (ov !== v.id && p < here && (!cheaper || (here - p) * qty[it.id] > cheaper.save))
              cheaper = { vendor: ov, save: (here - p) * qty[it.id] };
          }
        }
        return {
          id: it.id,
          name: it.name,
          vendor: v.id,
          qty: qty[it.id],
          unit: it.unit,
          ...(moved ? { price: here } : {}),
          home: it.vendor,
          moved,
          cheaper,
        };
      }),
  })).filter((x) => x.lines.length > 0);
  const suggestions = byVendor.flatMap((x) => x.lines.filter((l) => l.cheaper));
  const totalSave = suggestions.reduce((a, l) => a + l.cheaper!.save, 0);
  const moveTo = (itemId: string, home: string, to: string) =>
    setVia((prev) => {
      const next = { ...prev };
      if (to === home) delete next[itemId];
      else next[itemId] = to;
      return next;
    });
  const vendorShort = (id: string) => (VENDORS.find((v) => v.id === id)?.name ?? id).replace(/ \(.+\)$/, "");
  const findName = async (name: string) => {
    try {
      await navigator.clipboard.writeText(name);
    } catch {
      // 복사가 막혀도 사이트는 열린다
    }
  };

  const reset = () => {
    if (entered.length === 0) return;
    if (confirm("입력한 수량을 모두 지울까요?")) {
      setQty({});
      setPriceOverride({});
      setVia({});
    }
  };

  // Phase 2: 발주 완료 → 서버에 기록 저장
  const completeOrder = async () => {
    if (entered.length === 0 || saving) return;
    if (!confirm(`${branch} ${formatDate(orderDate)} 발주를 기록으로 저장할까요?\n저장하면 입력 칸은 비워져요.`)) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch,
          orderDate: toIsoDate(orderDate),
          qty: Object.fromEntries(entered.map((it) => [it.id, qty[it.id]])),
          prices: Object.fromEntries(
            Object.entries(priceOverride).filter(([id]) => variable.has(id) && (qty[id] ?? 0) > 0),
          ),
          via: Object.fromEntries(entered.filter((it) => vendorOf(it) !== it.vendor).map((it) => [it.id, vendorOf(it)])),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "저장하지 못했어요.");
      setQty({});
      setPriceOverride({});
      setVia({});
      setSaveMsg({ ok: true, text: `${branch} ${formatDate(orderDate)} 발주를 저장했어요.` });
    } catch (e) {
      setSaveMsg({
        ok: false,
        text: `${e instanceof Error ? e.message : "저장하지 못했어요."} 입력한 수량은 그대로 있어요.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (vendorId: string, text: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopied(vendorId);
      setTimeout(() => setCopied((c) => (c === vendorId ? null : c)), 2000);
    }
  };

  const isOpen = (g: Group) => openGroups[g.id] ?? g.days.includes(day);

  // 검색 / 입력한 것만 보기
  const q = normalize(search);
  const filtering = q !== "" || onlyEntered;
  const matches = (it: Item) =>
    (q === "" || normalize(it.name).includes(q)) && (!onlyEntered || (qty[it.id] ?? 0) > 0);
  const visibleGroups = filtering ? GROUPS.filter((g) => activeItems.some((it) => it.group === g.id && matches(it))) : GROUPS;

  return (
    <main className="flex-1 pb-[calc(7rem+env(safe-area-inset-bottom))]">
      {/* 상단 */}
      <AppHeader
        right={
          <button
            type="button"
            onClick={reset}
            className="text-sm text-muted border border-line rounded-[var(--radius)] px-3 py-1.5 disabled:opacity-40"
            disabled={entered.length === 0}
          >
            초기화
          </button>
        }
      />

      <div className="max-w-3xl mx-auto px-5 md:px-8 pt-8 flex flex-col gap-10">
        {/* 1. 지점 선택 */}
        <section>
          <p className="text-sm text-muted">지점</p>
          <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="지점 선택">
            {BRANCHES.map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={branch === b}
                onClick={() => setBranch(b)}
                className={`h-11 rounded-[var(--radius)] border font-semibold ${
                  branch === b ? "bg-accent text-on-accent border-accent" : "bg-surface border-line"
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </section>

        {/* 2. 오늘 발주할 것 */}
        <section>
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm text-muted">
                {formatDate(orderDate)} · {branch}
                {!isRealToday && " · 요일 바꿔보기 중"}
              </p>
              <h1 className="mt-1 text-2xl font-bold break-keep">
                {isRealToday ? "오늘" : `${DAY_NAMES[day]}요일에`} 발주할 곳 {todayGroups.length}곳
              </h1>
            </div>
            <label className="text-sm text-muted flex items-center gap-2">
              요일
              <select
                value={day}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setDayOverride(v === realDay ? null : v);
                  setOpenGroups({});
                }}
                className="h-9 border border-line rounded-[var(--radius)] bg-surface px-2 text-ink focus:outline-none focus:ring-2 focus:ring-accent"
              >
                {DAY_NAMES.map((n, i) => (
                  <option key={n} value={i}>
                    {n}
                    {i === realDay ? " (오늘)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* 요일 안내 */}
          {todayGroups.some((g) => g.dayNotes?.[day]) && (
            <ul className="mt-4 flex flex-col gap-2">
              {todayGroups
                .filter((g) => g.dayNotes?.[day])
                .map((g) => (
                  <li
                    key={g.id}
                    className="border border-accent text-accent rounded-[var(--radius)] px-4 py-2.5 text-sm font-semibold break-keep"
                  >
                    {g.title} · {g.dayNotes![day]}
                  </li>
                ))}
            </ul>
          )}

          <ul className="mt-4 bg-surface border border-line rounded-[var(--radius)] divide-y divide-line">
            {todayGroups.map((g) => {
              const dl = deadlineText(g, now, isRealToday);
              const items = activeItems.filter((it) => it.group === g.id);
              const done = items.filter((it) => (qty[it.id] ?? 0) > 0).length;
              return (
                <li key={g.id}>
                  <a href={`#group-${g.id}`} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{g.title}</p>
                      {dl ? (
                        <p
                          className={`text-sm ${
                            dl.urgent ? "text-accent font-semibold" : dl.passed ? "text-muted line-through" : "text-ink"
                          }`}
                        >
                          {dl.text}
                        </p>
                      ) : (
                        <p className="text-sm text-muted break-keep">{g.rule}</p>
                      )}
                    </div>
                    <p className="text-sm text-muted tabular-nums shrink-0">
                      입력 {done}/{items.length}
                    </p>
                  </a>
                </li>
              );
            })}
          </ul>
          {otherGroups.length > 0 && (
            <p className="mt-3 text-sm text-muted break-keep">
              오늘은 발주일 아님: {otherGroups.map((g) => `${g.title}(${daysLabel(g.days)})`).join(", ")}
            </p>
          )}

          {/* Phase 4: AI 수량 추천 */}
          <AiRecommend
            key={`${branch}-${isoOrderDate}`}
            branch={branch}
            isoOrderDate={isoOrderDate}
            activeItems={activeItems}
            qty={qty}
            onApply={(recs) =>
              setQty((prev) => {
                const next = { ...prev };
                for (const r of recs) if (!next[r.id]) next[r.id] = r.qty;
                return next;
              })
            }
          />
        </section>

        {/* 3. 수량 입력 */}
        <section>
          <h2 className="text-2xl font-bold">수량 입력</h2>
          <p className="mt-1 text-sm text-muted">필요한 품목에만 숫자를 넣어요. 지금 이 기기에 자동 저장돼요.</p>

          {/* 검색 + 바로가기 (스크롤해도 위에 고정) */}
          <div className="sticky top-0 z-10 -mx-5 md:-mx-8 px-5 md:px-8 pt-3 pb-2 bg-bg border-b border-line">
            <div className="flex gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="품목 검색 (예: 우삼겹)"
                aria-label="품목 검색"
                className="flex-1 min-w-0 h-11 border border-line rounded-[var(--radius)] bg-surface px-3 text-base focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <button
                type="button"
                onClick={() => setOnlyEntered((v) => !v)}
                aria-pressed={onlyEntered}
                className={`h-11 shrink-0 rounded-[var(--radius)] border px-3 text-sm font-semibold ${
                  onlyEntered ? "bg-accent text-on-accent border-accent" : "bg-surface border-line"
                }`}
              >
                입력한 것만
              </button>
            </div>
            <nav aria-label="발주 묶음 바로가기" className="mt-2 -mx-5 px-5 flex gap-2 overflow-x-auto [scrollbar-width:none]">
              {visibleGroups.map((g) => {
                const today = g.days.includes(day);
                return (
                  <a
                    key={g.id}
                    href={`#group-${g.id}`}
                    onClick={() => setOpenGroups((o) => ({ ...o, [g.id]: true }))}
                    className={`shrink-0 h-9 inline-flex items-center rounded-full border px-3 text-sm ${
                      today ? "border-ink text-ink font-semibold" : "border-line text-muted"
                    }`}
                  >
                    {g.title}
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="mt-4 flex flex-col gap-3">
            {visibleGroups.length === 0 && (
              <div className="bg-surface border border-line rounded-[var(--radius)] p-6">
                <p className="font-semibold">{onlyEntered && q === "" ? "아직 입력한 품목이 없어요" : "찾는 품목이 없어요"}</p>
                <p className="mt-1 text-sm text-muted">
                  {onlyEntered ? "'입력한 것만'을 끄면 전체 품목이 보여요." : "이름 일부만 써도 찾아져요. 예: 우삼, 펩시"}
                </p>
              </div>
            )}
            {visibleGroups.map((g) => (
              <GroupBlock
                key={g.id}
                group={g}
                orderable={g.days.includes(day)}
                open={filtering || isOpen(g)}
                onToggle={() => setOpenGroups((o) => ({ ...o, [g.id]: !isOpen(g) }))}
                qty={qty}
                setItemQty={setItemQty}
                activeItems={activeItems}
                variable={variable}
                savedPrices={savedPrices}
                priceOverride={priceOverride}
                setItemPrice={setItemPrice}
                day={day}
                filter={filtering ? matches : undefined}
              />
            ))}
          </div>
        </section>

        {/* 4·5. 발주처별 정리 + 문자 */}
        <section id="summary" className="scroll-mt-4">
          <h2 className="text-2xl font-bold">발주처별 정리</h2>
          {saveMsg && (
            <div
              role="status"
              className={`mt-4 rounded-[var(--radius)] border px-4 py-3 text-sm break-keep ${
                saveMsg.ok ? "border-ink bg-surface" : "border-accent text-accent font-semibold"
              }`}
            >
              {saveMsg.text}
              {saveMsg.ok && (
                <Link href="/app/history" className="ml-2 font-semibold underline underline-offset-2">
                  기록 보기
                </Link>
              )}
            </div>
          )}
          {byVendor.length === 0 ? (
            <div className="mt-4 bg-surface border border-line rounded-[var(--radius)] p-6">
              <p className="font-semibold">아직 입력한 수량이 없어요</p>
              <p className="mt-1 text-sm text-muted">위에서 수량을 넣으면 발주처별로 여기에 모여요.</p>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              {suggestions.length > 0 && (
                <div className="border-2 border-accent rounded-[var(--radius)] p-4 flex flex-col gap-2">
                  <p className="font-bold text-accent break-keep">
                    {suggestions.length}개 품목을 더 싼 곳으로 바꾸면 {won(totalSave)} 아껴요
                  </p>
                  <p className="text-sm text-muted break-keep">단가 화면에 적어 둔 CJ·식봄 가격 기준이에요.</p>
                  <button
                    type="button"
                    onClick={() => suggestions.forEach((l) => moveTo(l.id, l.home, l.cheaper!.vendor))}
                    className="h-11 bg-accent text-on-accent rounded-[var(--radius)] font-semibold"
                  >
                    싼 곳으로 모두 옮기기
                  </button>
                </div>
              )}
              {byVendor.map(({ vendor, lines }) => {
                const sms = vendor.method === "sms" ? buildSms(branch, orderDate, lines) : null;
                return (
                  <div key={vendor.id} className="bg-surface border border-line rounded-[var(--radius)] p-5">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-bold">{vendor.name}</p>
                      <span className="text-sm text-muted">{vendor.methodLabel}</span>
                    </div>
                    <CostLine lines={lines} prices={prices} />
                    {sms ? (
                      <>
                        <pre className="mt-3 text-sm leading-relaxed whitespace-pre-wrap font-sans bg-bg border border-line rounded-[var(--radius)] p-4">
                          {sms}
                        </pre>
                        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                          <a
                            href={`sms:?&body=${encodeURIComponent(sms)}`}
                            className="h-12 inline-flex items-center justify-center bg-accent text-on-accent rounded-[var(--radius)] px-4 font-semibold"
                          >
                            문자 앱으로 보내기
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopy(vendor.id, sms)}
                            className="h-12 border border-line rounded-[var(--radius)] px-4 text-sm font-semibold"
                          >
                            {copied === vendor.id ? "복사했어요" : "복사"}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <ul className="mt-3 divide-y divide-line">
                          {lines.map((l) => {
                            const search = searchLink(vendor, l.name);
                            const findHref = search ?? vendor.link;
                            return (
                              <li key={l.id} className="py-2 text-sm flex flex-col gap-1">
                                <div className="flex justify-between gap-3">
                                  <span className="min-w-0 break-keep">
                                    {l.name}
                                    {l.moved && (
                                      <span className="ml-1.5 text-xs border border-line text-muted rounded px-1 py-0.5">
                                        {vendorShort(l.home)}에서 옮김
                                      </span>
                                    )}
                                  </span>
                                  <span className="tabular-nums font-semibold shrink-0">{qtyText(l.qty, l.unit)}</span>
                                </div>
                                {(l.cheaper || l.moved || findHref) && (
                                  <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                                    {l.cheaper && (
                                      <button
                                        type="button"
                                        onClick={() => moveTo(l.id, l.home, l.cheaper!.vendor)}
                                        className="text-accent font-semibold underline underline-offset-2"
                                      >
                                        {vendorShort(l.cheaper.vendor)}이 {won(l.cheaper.save)} 싸요 · 옮기기
                                      </button>
                                    )}
                                    {l.moved && !l.cheaper && (
                                      <button
                                        type="button"
                                        onClick={() => moveTo(l.id, l.home, l.home)}
                                        className="text-muted underline underline-offset-2"
                                      >
                                        원래대로
                                      </button>
                                    )}
                                    {findHref && (
                                      <a
                                        href={findHref}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={() => !search && findName(l.name)}
                                        className="inline-flex items-center h-8 border border-line rounded-[var(--radius)] px-2.5 font-semibold"
                                      >
                                        {vendorShort(vendor.id)}에서 찾기 ↗
                                      </a>
                                    )}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                        {vendor.link && !vendor.searchUrl && lines.length > 0 && (
                          <p className="mt-2 text-xs text-muted break-keep">
                            &lsquo;찾기&rsquo;를 누르면 품목 이름이 복사돼요. 사이트 검색창에 붙여넣으세요.
                          </p>
                        )}
                        {vendor.link && (
                          <a
                            href={vendor.link}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-3 inline-flex border border-line rounded-[var(--radius)] px-4 py-2 text-sm font-semibold"
                          >
                            {vendor.name} 열기 ↗
                          </a>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
              <div className="mt-2">
                <TotalLine lines={byVendor.flatMap((x) => x.lines)} prices={prices} />
                <button
                  type="button"
                  onClick={completeOrder}
                  disabled={saving}
                  className="w-full h-12 bg-ink text-surface rounded-[var(--radius)] font-semibold disabled:opacity-60"
                >
                  {saving ? "저장하는 중…" : "발주 완료 · 기록 저장"}
                </button>
                <p className="mt-2 text-sm text-muted break-keep">
                  각 발주처에 주문을 넣은 뒤 눌러 주세요. 지점별 기록에 남고 입력 칸은 비워져요.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 하단 고정 바 */}
      <div className="fixed bottom-0 inset-x-0 border-t border-line bg-surface">
        <div className="max-w-3xl mx-auto px-5 md:px-8 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
          <p className="text-sm text-muted tabular-nums">
            품목 <span className="text-ink font-semibold">{entered.length}</span>개 · 발주처{" "}
            <span className="text-ink font-semibold">{byVendor.length}</span>곳
          </p>
          <a
            href="#summary"
            className="bg-accent text-on-accent rounded-[var(--radius)] px-5 py-3 font-semibold text-sm"
          >
            정리 보기
          </a>
        </div>
      </div>
    </main>
  );
}

type Rec = { id: string; qty: number; reason: string };

// AI 수량 추천: 버튼 → 추천 목록 확인 → "추천 수량 담기"로 빈 칸에만 채움
function AiRecommend({
  branch,
  isoOrderDate,
  activeItems,
  qty,
  onApply,
}: {
  branch: Branch;
  isoOrderDate: string;
  activeItems: Item[];
  qty: Record<string, number>;
  onApply: (recs: Rec[]) => void;
}) {
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "error"; text: string }
    | { kind: "notice"; text: string }
    | { kind: "done"; recs: Rec[]; basedOn: number; applied: boolean }
  >({ kind: "idle" });

  const ask = async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch, orderDate: isoOrderDate }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "AI 추천을 받지 못했어요.");
      if (d.notice) setState({ kind: "notice", text: d.notice });
      else if (!d.recommendations?.length)
        setState({ kind: "notice", text: "오늘은 추천할 품목이 없어요. 최근에 주문한 품목은 아직 주문할 때가 아니에요." });
      else setState({ kind: "done", recs: d.recommendations, basedOn: d.basedOn, applied: false });
    } catch (e) {
      setState({ kind: "error", text: e instanceof Error ? e.message : "AI 추천을 받지 못했어요." });
    }
  };

  const nameOf = (id: string) => activeItems.find((it) => it.id === id)?.name ?? id;

  if (state.kind === "idle" || state.kind === "loading") {
    return (
      <button
        type="button"
        onClick={ask}
        disabled={state.kind === "loading"}
        className="mt-4 w-full h-12 border border-ink rounded-[var(--radius)] bg-surface font-semibold disabled:opacity-60"
      >
        {state.kind === "loading" ? "AI가 지난 발주를 살펴보는 중…" : `AI 추천 받기 · ${branch} 지난 발주 기준`}
      </button>
    );
  }

  return (
    <div className="mt-4 bg-surface border border-ink rounded-[var(--radius)] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold">AI 추천</p>
        <button type="button" onClick={() => setState({ kind: "idle" })} className="text-sm text-muted">
          닫기
        </button>
      </div>
      {state.kind === "error" && (
        <>
          <p className="mt-2 text-sm text-accent font-semibold break-keep">{state.text}</p>
          <button
            type="button"
            onClick={ask}
            className="mt-3 border border-line rounded-[var(--radius)] px-4 py-2 text-sm font-semibold"
          >
            다시 시도
          </button>
        </>
      )}
      {state.kind === "notice" && <p className="mt-2 text-sm text-muted break-keep">{state.text}</p>}
      {state.kind === "done" && (
        <>
          <p className="mt-1 text-sm text-muted">최근 8주 발주 {state.basedOn}건을 보고 추천했어요. 확인 후 담아 주세요.</p>
          <ul className="mt-3 divide-y divide-line">
            {state.recs.map((r) => {
              const cur = qty[r.id] ?? 0;
              return (
                <li key={r.id} className="py-2 flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold break-keep">{nameOf(r.id)}</p>
                    <p className="text-muted break-keep">{r.reason}</p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="font-bold">
                      {qtyText(r.qty, activeItems.find((it) => it.id === r.id)?.unit)}
                    </p>
                    {cur > 0 && <p className="text-xs text-muted">입력 {cur}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => {
              onApply(state.recs);
              setState({ ...state, applied: true });
            }}
            disabled={state.applied}
            className="mt-3 w-full h-12 bg-accent text-on-accent rounded-[var(--radius)] font-semibold disabled:opacity-60"
          >
            {state.applied ? "담았어요 · 아래에서 고칠 수 있어요" : "추천 수량 담기 (빈 칸만)"}
          </button>
          <p className="mt-2 text-xs text-muted break-keep">
            AI 추천은 참고용이에요. 재고를 보고 꼭 확인해 주세요. 이미 수량을 넣은 품목은 바꾸지 않아요.
          </p>
        </>
      )}
    </div>
  );
}

// 예상 금액 (단가가 있는 품목만 합산)
function CostLine({ lines, prices }: { lines: { id: string; qty: number }[]; prices: Record<string, number> }) {
  const { total, missing } = orderTotal(lines as OrderLine[], prices);
  if (total === 0 && missing === lines.length) return null;
  return (
    <p className="mt-1 text-sm text-muted tabular-nums">
      예상 <span className="text-ink font-semibold">{won(total)}</span>
      {missing > 0 && ` · 단가 없는 품목 ${missing}개 제외`}
    </p>
  );
}

function TotalLine({ lines, prices }: { lines: { id: string; qty: number }[]; prices: Record<string, number> }) {
  const { total, missing } = orderTotal(lines as OrderLine[], prices);
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <span className="text-sm text-muted">
        예상 합계{missing > 0 && ` (단가 없는 품목 ${missing}개 제외)`}
      </span>
      <span className="text-2xl font-bold tabular-nums">{won(total)}</span>
    </div>
  );
}

function GroupBlock({
  group,
  orderable,
  open,
  onToggle,
  qty,
  setItemQty,
  day,
  filter,
  activeItems,
  variable,
  savedPrices,
  priceOverride,
  setItemPrice,
}: {
  group: Group;
  orderable: boolean;
  open: boolean;
  onToggle: () => void;
  qty: Record<string, number>;
  setItemQty: (id: string, v: number) => void;
  day: number;
  filter?: (it: Item) => boolean;
  activeItems: Item[];
  variable: Set<string>;
  savedPrices: Record<string, number>;
  priceOverride: Record<string, number>;
  setItemPrice: (id: string, text: string) => void;
}) {
  const all = activeItems.filter((it) => it.group === group.id);
  const items = filter ? all.filter(filter) : all;
  const zones: { zone: string | undefined; items: Item[] }[] = [];
  for (const it of items) {
    const last = zones[zones.length - 1];
    if (last && last.zone === it.zone) last.items.push(it);
    else zones.push({ zone: it.zone, items: [it] });
  }
  const done = all.filter((it) => (qty[it.id] ?? 0) > 0).length;

  return (
    <div id={`group-${group.id}`} className="bg-surface border border-line rounded-[var(--radius)] scroll-mt-40">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full px-4 py-3 min-h-14 flex items-center justify-between gap-3 text-left"
      >
        <div className="min-w-0">
          <p className="font-bold">
            {group.title}
            {!orderable && <span className="ml-2 text-sm font-normal text-muted">오늘은 발주일 아님</span>}
          </p>
          <p className="text-sm text-muted break-keep">{group.rule}</p>
        </div>
        <span className="text-sm text-muted shrink-0 tabular-nums">
          {done > 0 ? `${done}개 입력 ` : ""}
          {open ? "접기" : "펼치기"}
        </span>
      </button>
      {open && (
        <div className="border-t border-line">
          {zones.map((z, zi) => (
            <div key={zi}>
              {z.zone && <p className="px-4 pt-3 pb-1 text-sm text-muted">{z.zone}</p>}
              <ul className="divide-y divide-line">
                {z.items.map((it) => (
                  <QtyRow
                    key={it.id}
                    item={it}
                    value={qty[it.id] ?? 0}
                    onChange={(v) => setItemQty(it.id, v)}
                    d2Today={group.id === "sikbom" && day === 3}
                    variable={variable.has(it.id)}
                    lastPrice={savedPrices[it.id]}
                    price={priceOverride[it.id]}
                    onPriceChange={(t) => setItemPrice(it.id, t)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function QtyRow({
  item,
  value,
  onChange,
  d2Today,
  variable,
  lastPrice,
  price,
  onPriceChange,
}: {
  item: Item;
  value: number;
  onChange: (v: number) => void;
  d2Today: boolean;
  variable: boolean;
  lastPrice?: number;
  price?: number;
  onPriceChange: (text: string) => void;
}) {
  return (
    <li className="px-4 py-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={`break-keep ${value > 0 ? "font-semibold" : ""}`}>
            {item.name}
            {item.d2 && (
              <span
                className={`ml-2 text-xs border rounded px-1.5 py-0.5 align-middle ${
                  d2Today ? "border-accent text-accent font-semibold" : "border-line text-muted"
                }`}
              >
                D-2
              </span>
            )}
            {variable && (
              <span className="ml-2 text-xs border border-line text-muted rounded px-1.5 py-0.5 align-middle">변동</span>
            )}
          </p>
          {item.note && <p className="text-xs text-muted break-keep">{item.note}</p>}
        </div>
        <div className="flex items-center shrink-0">
          <button
            type="button"
            aria-label={`${item.name} 하나 빼기`}
            onClick={() => onChange(value - 1)}
            disabled={value === 0}
            className="w-11 h-11 border border-line rounded-l-[var(--radius)] text-xl disabled:opacity-40 active:bg-bg"
          >
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            aria-label={`${item.name} 수량`}
            value={value === 0 ? "" : value}
            placeholder="0"
            onChange={(e) => onChange(Number(e.target.value))}
            onFocus={(e) => e.currentTarget.select()}
            enterKeyHint="done"
            className={`w-14 h-11 text-base border-y border-line text-center tabular-nums bg-surface focus:outline-none focus:ring-2 focus:ring-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none ${
              value > 0 ? "text-accent font-bold" : ""
            }`}
          />
          <button
            type="button"
            aria-label={`${item.name} 하나 더하기`}
            onClick={() => onChange(value + 1)}
            className="w-11 h-11 border border-line rounded-r-[var(--radius)] text-xl active:bg-bg"
          >
            +
          </button>
          {item.unit && <span className="ml-1.5 w-8 text-sm text-muted">{item.unit}</span>}
        </div>
      </div>
      {variable && value > 0 && (
        <label className="mt-2 flex items-center justify-end gap-2 text-sm">
          <span className="text-muted">오늘 단가</span>
          <input
            type="text"
            inputMode="numeric"
            aria-label={`${item.name} 오늘 단가`}
            value={price === undefined ? "" : price.toLocaleString("ko-KR")}
            placeholder={lastPrice !== undefined ? `지난 ${lastPrice.toLocaleString("ko-KR")}` : "단가 입력"}
            onChange={(e) => onPriceChange(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            className="w-36 h-11 border border-line rounded-[var(--radius)] bg-surface px-3 text-right text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <span className="text-muted">원</span>
        </label>
      )}
    </li>
  );
}
