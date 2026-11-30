"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AppHeader from "../AppHeader";
import { BRANCHES, groupLinesByVendor, won, type Branch } from "../data";
import { useCatalog } from "../useCatalog";

type Bucket = { total: number; orders: number; vendors: Record<string, number> };
type Costs = { month: string; branches: Record<Branch, Bucket>; missing: { id: string; name: string }[] };
type Filter = Branch | "전체";

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(key: string, n: number) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return `${y}년 ${m}월`;
}

export default function CostsApp() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [filter, setFilter] = useState<Filter>("전체");
  const [data, setData] = useState<Costs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { catalog } = useCatalog();

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/costs?month=${month}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "비용을 불러오지 못했어요.");
        if (!cancelled) {
          setData(d as Costs);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "비용을 불러오지 못했어요.");
      });
    return () => {
      cancelled = true;
    };
  }, [month]);

  const changeMonth = (n: number) => {
    setData(null);
    setMonth((m) => shiftMonth(m, n));
  };
  const isCurrent = month === monthKey(new Date());

  // 선택한 지점(또는 전체)의 발주처별 금액
  const vendorTotals: Record<string, number> = {};
  let total = 0;
  let orders = 0;
  if (data) {
    for (const b of BRANCHES) {
      if (filter !== "전체" && filter !== b) continue;
      const bucket = data.branches[b];
      total += bucket.total;
      orders += bucket.orders;
      for (const [v, amt] of Object.entries(bucket.vendors)) vendorTotals[v] = (vendorTotals[v] ?? 0) + amt;
    }
  }
  const vendorRows = groupLinesByVendor(
    Object.keys(vendorTotals).map((id) => ({ vendor: id })),
    catalog?.vendors ?? [],
  ).map((x) => ({ vendor: x.vendor, amount: vendorTotals[x.vendor.id] }));
  vendorRows.sort((a, b) => b.amount - a.amount);
  const branchMax = data ? Math.max(1, ...BRANCHES.map((b) => data.branches[b].total)) : 1;

  return (
    <main className="flex-1 pb-16">
      <AppHeader />
      <div className="max-w-3xl mx-auto px-5 md:px-8 pt-8 flex flex-col gap-8">
        {/* 월 고르기 */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="이전 달"
            className="w-11 h-11 border border-line rounded-[var(--radius)] bg-surface text-lg"
          >
            ‹
          </button>
          <h1 className="text-2xl font-bold tabular-nums">{monthLabel(month)}</h1>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="다음 달"
            disabled={isCurrent}
            className="w-11 h-11 border border-line rounded-[var(--radius)] bg-surface text-lg disabled:opacity-30"
          >
            ›
          </button>
        </div>

        {error ? (
          <div className="bg-surface border border-accent rounded-[var(--radius)] p-6">
            <p className="font-semibold text-accent">{error}</p>
            <p className="mt-1 text-sm text-muted">화면을 새로고침해 주세요.</p>
          </div>
        ) : !data ? (
          <p className="text-sm text-muted">불러오는 중…</p>
        ) : (
          <>
            {/* 지점별 합계 */}
            <section>
              <h2 className="text-sm text-muted">지점별 발주 금액</h2>
              <ul className="mt-3 bg-surface border border-line rounded-[var(--radius)] divide-y divide-line">
                {BRANCHES.map((b) => {
                  const bucket = data.branches[b];
                  return (
                    <li key={b} className="px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold">{b}</span>
                        <span className="tabular-nums">
                          <span className="font-bold">{won(bucket.total)}</span>
                          <span className="text-sm text-muted"> · {bucket.orders}건</span>
                        </span>
                      </div>
                      <div className="mt-2 h-2 rounded-full bg-bg overflow-hidden">
                        <div className="h-full bg-accent rounded-full" style={{ width: `${(bucket.total / branchMax) * 100}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* 발주처별 비중 */}
            <section>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-sm text-muted">발주처별 비중</h2>
                  <p className="mt-1 text-2xl font-bold tabular-nums">{won(total)}</p>
                  <p className="text-sm text-muted">{filter} · 발주 {orders}건</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label="지점 거르기">
                {(["전체", ...BRANCHES] as Filter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={filter === f}
                    onClick={() => setFilter(f)}
                    className={`h-11 rounded-[var(--radius)] border text-sm font-semibold ${
                      filter === f ? "bg-accent text-on-accent border-accent" : "bg-surface border-line"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {vendorRows.length === 0 ? (
                <div className="mt-3 bg-surface border border-line rounded-[var(--radius)] p-6">
                  <p className="font-semibold">이 달에는 금액이 잡힌 발주가 없어요</p>
                  <p className="mt-1 text-sm text-muted break-keep">
                    발주 입력에서 &lsquo;발주 완료&rsquo;로 저장하고, 단가 화면에서 품목 단가를 넣으면 여기에 모여요.
                  </p>
                </div>
              ) : (
                <ul className="mt-3 bg-surface border border-line rounded-[var(--radius)] divide-y divide-line">
                  {vendorRows.map(({ vendor, amount }) => {
                    const pct = total > 0 ? (amount / total) * 100 : 0;
                    return (
                      <li key={vendor.id} className="px-4 py-3">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="font-semibold">{vendor.name}</span>
                          <span className="tabular-nums">
                            {won(amount)} <span className="text-muted">· {pct.toFixed(0)}%</span>
                          </span>
                        </div>
                        <div className="mt-2 h-2 rounded-full bg-bg overflow-hidden">
                          <div className="h-full bg-ink rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {data.missing.length > 0 && (
              <section className="bg-surface border border-accent rounded-[var(--radius)] p-5">
                <p className="font-semibold text-accent">단가 미입력 품목 {data.missing.length}개는 금액에서 빠졌어요</p>
                <p className="mt-1 text-sm text-muted break-keep">
                  {data.missing
                    .slice(0, 8)
                    .map((m) => m.name)
                    .join(", ")}
                  {data.missing.length > 8 && ` 외 ${data.missing.length - 8}개`}
                </p>
                <Link
                  href="/app/prices"
                  className="mt-3 inline-flex border border-line rounded-[var(--radius)] px-4 py-2 text-sm font-semibold"
                >
                  단가 넣으러 가기
                </Link>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
