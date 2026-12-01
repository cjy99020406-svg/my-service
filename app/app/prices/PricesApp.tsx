"use client";

import { useEffect, useState } from "react";
import AppHeader from "../AppHeader";
import { CatalogLoading } from "../CatalogGate";
import PhotoImport from "./PhotoImport";
import {
  MAX_PRICE,
  compareVendorsFor,
  periodLabel,
  won,
  type Catalog,
  type ComparePrices,
  type PriceMap,
} from "../data";
import { useCatalog } from "../useCatalog";

function normalize(t: string) {
  return t.replace(/\s+/g, "").toLowerCase();
}

export default function PricesApp() {
  const { catalog, error } = useCatalog();
  if (!catalog) {
    return (
      <main className="flex-1">
        <AppHeader />
        <CatalogLoading error={error} />
      </main>
    );
  }
  return <PricesView catalog={catalog} />;
}

function PricesView({ catalog }: { catalog: Catalog }) {
  const { groups: GROUPS, items: ITEMS, vendors: VENDORS } = catalog;
  const [saved, setSaved] = useState<PriceMap | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({}); // 바꾼 칸만 (itemId → 입력 문자열)
  const [savedVariable, setSavedVariable] = useState<Set<string>>(new Set());
  const [draftVariable, setDraftVariable] = useState<Record<string, boolean>>({});
  // Phase 6: CJ↔식봄 다른 곳 가격
  const [savedCompare, setSavedCompare] = useState<ComparePrices>({});
  const [draftCompare, setDraftCompare] = useState<Record<string, string>>({}); // "itemId|vendorId" → 입력 문자열
  const [search, setSearch] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/prices")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "단가를 불러오지 못했어요.");
        setSaved(d.prices ?? {});
        setSavedVariable(new Set(d.variable ?? []));
        setSavedCompare(d.compare ?? {});
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "단가를 불러오지 못했어요."));
  }, []);

  // 실제로 값이 달라진 칸만 모은다
  const changes: Record<string, number | null> = {};
  let invalid = false;
  for (const [id, text] of Object.entries(draft)) {
    const t = text.replace(/[,\s원]/g, "");
    const next = t === "" ? null : Number(t);
    if (next !== null && !(Number.isInteger(next) && next >= 0 && next <= MAX_PRICE)) {
      invalid = true;
      continue;
    }
    if ((saved?.[id] ?? null) !== next) changes[id] = next;
  }
  const compareChanges: Record<string, Record<string, number | null>> = {};
  for (const [key, text] of Object.entries(draftCompare)) {
    const [id, vendor] = key.split("|");
    const t = text.replace(/[,\s원]/g, "");
    const next = t === "" ? null : Number(t);
    if (next !== null && !(Number.isInteger(next) && next >= 0 && next <= MAX_PRICE)) {
      invalid = true;
      continue;
    }
    if ((savedCompare[id]?.[vendor] ?? null) !== next) (compareChanges[id] ??= {})[vendor] = next;
  }
  const variableChanges: Record<string, boolean> = {};
  for (const [id, v] of Object.entries(draftVariable)) if (savedVariable.has(id) !== v) variableChanges[id] = v;
  const isVariable = (id: string) => draftVariable[id] ?? savedVariable.has(id);
  const changeCount = new Set([...Object.keys(changes), ...Object.keys(variableChanges), ...Object.keys(compareChanges)])
    .size;

  const save = async () => {
    if (changeCount === 0 || saving) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/prices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: changes, variable: variableChanges, compare: compareChanges }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "저장하지 못했어요.");
      setSaved(d.prices ?? {});
      setSavedVariable(new Set(d.variable ?? []));
      setSavedCompare(d.compare ?? {});
      setDraft({});
      setDraftVariable({});
      setDraftCompare({});
      setStatus({ ok: true, text: `${changeCount}개 품목을 저장했어요.` });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "저장하지 못했어요." });
    } finally {
      setSaving(false);
    }
  };

  const q = normalize(search);
  const vendorName = (id: string) => VENDORS.find((v) => v.id === id)?.name ?? id;
  const valueOf = (id: string) => draft[id] ?? (saved?.[id] !== undefined ? String(saved[id]) : "");
  const compareValueOf = (id: string, vendor: string) =>
    draftCompare[`${id}|${vendor}`] ?? (savedCompare[id]?.[vendor] !== undefined ? String(savedCompare[id][vendor]) : "");
  const numberOf = (text: string) => {
    const t = text.replace(/[,\s원]/g, "");
    return t === "" || isNaN(Number(t)) ? undefined : Number(t);
  };
  const filled = saved ? ITEMS.filter((it) => saved[it.id] !== undefined).length : 0;

  return (
    <main className="flex-1 pb-[calc(7rem+env(safe-area-inset-bottom))]">
      <AppHeader />
      <div className="max-w-3xl mx-auto px-5 md:px-8 pt-8 flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold">단가</h1>
          <p className="mt-1 text-sm text-muted break-keep">
            품목 1개(발주 단위)당 가격이에요. 세 지점이 같이 써요. 발주 완료할 때의 단가가 기록에 함께 남아요.
            시세에 따라 바뀌는 품목은 &lsquo;변동&rsquo;을 켜 두면 발주할 때 그날 단가를 넣을 수 있어요.
          </p>
          {saved && (
            <p className="mt-2 text-sm tabular-nums">
              입력한 단가 <span className="font-semibold">{filled}</span> / {ITEMS.length}개
            </p>
          )}
        </div>

        {loadError ? (
          <div className="bg-surface border border-accent rounded-[var(--radius)] p-6">
            <p className="font-semibold text-accent">{loadError}</p>
            <p className="mt-1 text-sm text-muted">화면을 새로고침해 주세요.</p>
          </div>
        ) : saved === null ? (
          <p className="text-sm text-muted">불러오는 중…</p>
        ) : (
          <>
            <PhotoImport
              catalog={catalog}
              onApply={(entries) => {
                setStatus({ ok: true, text: `${entries.length}개 단가를 채웠어요. 확인하고 저장을 눌러 주세요.` });
                setDraft((d) => {
                  const next = { ...d };
                  for (const e of entries) if (!e.compareVendor) next[e.itemId] = String(e.price);
                  return next;
                });
                setDraftCompare((d) => {
                  const next = { ...d };
                  for (const e of entries) if (e.compareVendor) next[`${e.itemId}|${e.compareVendor}`] = String(e.price);
                  return next;
                });
              }}
            />
            <div className="sticky top-0 z-10 -mx-5 md:-mx-8 px-5 md:px-8 py-3 bg-bg border-b border-line flex gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="품목 검색"
                aria-label="품목 검색"
                className="flex-1 min-w-0 h-11 border border-line rounded-[var(--radius)] bg-surface px-3 text-base focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <button
                type="button"
                onClick={() => setOnlyMissing((v) => !v)}
                aria-pressed={onlyMissing}
                className={`h-11 shrink-0 rounded-[var(--radius)] border px-3 text-sm font-semibold ${
                  onlyMissing ? "bg-accent text-on-accent border-accent" : "bg-surface border-line"
                }`}
              >
                미입력만
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {GROUPS.map((g) => {
                const items = ITEMS.filter(
                  (it) =>
                    it.group === g.id &&
                    (q === "" || normalize(it.name).includes(q)) &&
                    (!onlyMissing || saved[it.id] === undefined),
                );
                if (items.length === 0) return null;
                return (
                  <section key={g.id} className="bg-surface border border-line rounded-[var(--radius)]">
                    <h2 className="px-4 py-3 font-bold border-b border-line">{g.title}</h2>
                    <ul className="divide-y divide-line">
                      {items.map((it) => {
                        const changed = it.id in changes || it.id in variableChanges || it.id in compareChanges;
                        const vari = isVariable(it.id);
                        return (
                          <li key={it.id} className="px-4 py-2">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className={`break-keep ${changed ? "font-semibold" : ""}`}>{it.name}</p>
                                <p className="text-xs text-muted">
                                  {vendorName(it.vendor)}
                                  {it.period && ` · ${periodLabel(it.period)}`}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  aria-pressed={vari}
                                  aria-label={`${it.name} 변동 단가`}
                                  onClick={() => {
                                    setStatus(null);
                                    setDraftVariable((d) => ({ ...d, [it.id]: !vari }));
                                  }}
                                  className={`h-9 rounded-full border px-2.5 text-xs font-semibold ${
                                    vari ? "bg-ink text-surface border-ink" : "border-line text-muted"
                                  }`}
                                >
                                  변동
                                </button>
                                <label className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    aria-label={`${it.name} 단가`}
                                    value={valueOf(it.id)}
                                    placeholder="미입력"
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) => {
                                      setStatus(null);
                                      setDraft((d) => ({ ...d, [it.id]: e.target.value }));
                                    }}
                                    className={`w-24 h-11 border rounded-[var(--radius)] bg-surface px-3 text-right text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-accent ${
                                      changed ? "border-accent" : "border-line"
                                    }`}
                                  />
                                  <span className="text-sm text-muted whitespace-nowrap">원{it.unit && `/${it.unit}`}</span>
                                </label>
                              </div>
                            </div>
                            {compareVendorsFor(it.vendor).map((cv) => {
                              const own = numberOf(valueOf(it.id));
                              const other = numberOf(compareValueOf(it.id, cv));
                              const cvName = vendorName(cv).replace(/ \(.+\)$/, "");
                              const key = `${it.id}|${cv}`;
                              return (
                                <div key={cv} className="mt-1.5 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-sm">
                                  {own !== undefined && other !== undefined && own !== other && (
                                    <span className={`whitespace-nowrap ${other < own ? "text-accent font-semibold" : "text-muted"}`}>
                                      {other < own ? `${cvName}이 ${won(own - other)} 싸요` : `여기가 ${won(other - own)} 싸요`}
                                    </span>
                                  )}
                                  <label className="flex items-center gap-1.5">
                                    <span className="text-muted whitespace-nowrap">{cvName} 가격</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      aria-label={`${it.name} ${cvName} 가격`}
                                      value={compareValueOf(it.id, cv)}
                                      placeholder="비교용"
                                      onFocus={(e) => e.currentTarget.select()}
                                      onChange={(e) => {
                                        setStatus(null);
                                        setDraftCompare((d) => ({ ...d, [key]: e.target.value }));
                                      }}
                                      className={`w-24 h-10 border rounded-[var(--radius)] bg-surface px-3 text-right text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-accent ${
                                        it.id in compareChanges ? "border-accent" : "border-line"
                                      }`}
                                    />
                                    <span className="text-muted whitespace-nowrap">원</span>
                                  </label>
                                </div>
                              );
                            })}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 하단 저장 바 */}
      <div className="fixed bottom-0 inset-x-0 border-t border-line bg-surface">
        <div className="max-w-3xl mx-auto px-5 md:px-8 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
          <p
            role="status"
            className={`text-sm break-keep ${status && !status.ok ? "text-accent font-semibold" : "text-muted"}`}
          >
            {invalid
              ? "숫자만 넣어 주세요. (예: 12000)"
              : status
                ? status.text
                : changeCount > 0
                  ? `바꾼 품목 ${changeCount}개`
                  : "바꾼 단가가 없어요"}
          </p>
          <button
            type="button"
            onClick={save}
            disabled={changeCount === 0 || saving || invalid}
            className="shrink-0 bg-accent text-on-accent rounded-[var(--radius)] px-5 py-3 font-semibold text-sm disabled:opacity-40"
          >
            {saving ? "저장하는 중…" : "저장"}
          </button>
        </div>
      </div>
    </main>
  );
}

