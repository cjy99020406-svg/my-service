"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppHeader from "../AppHeader";
import { BRANCHES, DAY_NAMES, STORAGE_KEY, groupLinesByVendor, orderTotal, qtyText, won, type Branch, type OrderRecord } from "../data";
import { useCatalog } from "../useCatalog";
import { usePrices } from "../usePrices";

type Filter = Branch | "전체";

function savedBranch(): Branch | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const b = raw ? (JSON.parse(raw) as { branch?: Branch }).branch : undefined;
    return b && BRANCHES.includes(b) ? b : null;
  } catch {
    return null;
  }
}

function formatIsoDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return `${m}/${d}(${DAY_NAMES[day]})`;
}

function formatTime(iso: string) {
  const d = new Date(iso);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")} 저장`;
}

export default function HistoryApp() {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>(() => savedBranch() ?? "전체");
  const [orders, setOrders] = useState<OrderRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const { prices, variable } = usePrices();
  const { catalog } = useCatalog();
  // 단가 고치기 (거래명세서 받은 뒤 실제 금액으로)
  const [editId, setEditId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const startEdit = (o: OrderRecord) => {
    setEditId(o.id);
    setEditError(null);
    setEditDraft(
      Object.fromEntries(
        o.items.map((l) => {
          const p = l.price ?? prices[l.id];
          return [l.id, p === undefined ? "" : p.toLocaleString("ko-KR")];
        }),
      ),
    );
  };

  const saveEdit = async (o: OrderRecord) => {
    const changes: Record<string, number | null> = {};
    for (const l of o.items) {
      const t = (editDraft[l.id] ?? "").replace(/[^\d]/g, "");
      const next = t === "" ? null : Number(t);
      const cur = l.price ?? null;
      if (next !== cur && !(next === null && cur === null)) changes[l.id] = next;
    }
    if (Object.keys(changes).length === 0) {
      setEditId(null);
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/orders/${o.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: changes }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "단가를 고치지 못했어요.");
      setOrders((list) => list?.map((x) => (x.id === o.id ? (d.order as OrderRecord) : x)) ?? null);
      setEditId(null);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "단가를 고치지 못했어요.");
    } finally {
      setEditSaving(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const url = filter === "전체" ? "/api/orders" : `/api/orders?branch=${encodeURIComponent(filter)}`;
    fetch(url)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "기록을 불러오지 못했어요.");
        if (!cancelled) {
          setOrders(data.orders as OrderRecord[]);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "기록을 불러오지 못했어요.");
      });
    return () => {
      cancelled = true;
    };
  }, [filter, reload]);

  const changeFilter = (f: Filter) => {
    setFilter(f);
    setOrders(null);
    setOpenId(null);
  };

  // 다시 담기: 이 기록의 지점·수량을 입력 화면에 채운다
  const reorder = (o: OrderRecord) => {
    let hasCurrent = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const cur = raw ? (JSON.parse(raw) as { qty?: Record<string, number> }).qty : undefined;
      hasCurrent = !!cur && Object.keys(cur).length > 0;
    } catch {
      // 무시
    }
    if (hasCurrent && !confirm("지금 입력 중인 수량이 있어요. 이 기록의 수량으로 바꿀까요?")) return;
    const qty = Object.fromEntries(o.items.map((it) => [it.id, it.qty]));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ branch: o.branch, qty }));
    } catch {
      alert("이 기기에 저장할 수 없어서 다시 담지 못했어요.");
      return;
    }
    router.push("/app");
  };

  return (
    <main className="flex-1 pb-16">
      <AppHeader />

      <div className="max-w-3xl mx-auto px-5 md:px-8 pt-8 flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold">발주 기록</h1>
          <p className="mt-1 text-sm text-muted break-keep">
            &lsquo;발주 완료&rsquo;로 저장한 기록이에요. 어느 기기에서 열어도 같은 기록이 보여요.
          </p>
        </div>

        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="지점 거르기">
          {(["전체", ...BRANCHES] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={filter === f}
              onClick={() => changeFilter(f)}
              className={`h-11 rounded-[var(--radius)] border text-sm font-semibold ${
                filter === f ? "bg-accent text-on-accent border-accent" : "bg-surface border-line"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        {error ? (
          <div className="bg-surface border border-accent rounded-[var(--radius)] p-6">
            <p className="font-semibold text-accent">{error}</p>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setReload((n) => n + 1);
              }}
              className="mt-3 border border-line rounded-[var(--radius)] px-4 py-2 text-sm font-semibold"
            >
              다시 불러오기
            </button>
          </div>
        ) : orders === null ? (
          <p className="text-sm text-muted">불러오는 중…</p>
        ) : orders.length === 0 ? (
          <div className="bg-surface border border-line rounded-[var(--radius)] p-6">
            <p className="font-semibold">아직 기록이 없어요</p>
            <p className="mt-1 text-sm text-muted break-keep">
              발주 입력 화면에서 수량을 넣고 &lsquo;발주 완료&rsquo;를 누르면 여기에 쌓여요.
            </p>
            <Link
              href="/app"
              className="mt-4 inline-flex bg-accent text-on-accent rounded-[var(--radius)] px-5 py-3 font-semibold"
            >
              발주 입력하러 가기
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {orders.map((o) => {
              const open = openId === o.id;
              const editing = editId === o.id;
              const vendors = groupLinesByVendor(o.items, catalog?.vendors ?? []);
              return (
                <li key={o.id} className="bg-surface border border-line rounded-[var(--radius)]">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : o.id)}
                    aria-expanded={open}
                    className="w-full px-4 py-3 min-h-14 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <p className="font-bold">
                        {formatIsoDate(o.orderDate)} · {o.branch}
                      </p>
                      <p className="text-sm tabular-nums">
                        {(() => {
                          const { total, missing } = orderTotal(o.items, prices);
                          return (
                            <>
                              <span className="font-semibold">{won(total)}</span>
                              {missing > 0 && <span className="text-muted"> · 단가 없는 품목 {missing}개</span>}
                            </>
                          );
                        })()}
                      </p>
                      <p className="text-sm text-muted break-keep">
                        품목 {o.items.length}개 · {vendors.map((x) => x.vendor.name.replace(/ \(.+\)$/, "")).join(", ")}
                      </p>
                    </div>
                    <span className="text-sm text-muted shrink-0">{open ? "접기" : "펼치기"}</span>
                  </button>
                  {open && (
                    <div className="border-t border-line px-4 py-3">
                      {vendors.map(({ vendor, lines }) => (
                        <div key={vendor.id} className="py-2">
                          <p className="text-sm text-muted">{vendor.name}</p>
                          <ul className="mt-1 divide-y divide-line">
                            {lines.map((l) => {
                              const p = l.price ?? prices[l.id];
                              return (
                                <li key={l.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                                  <span className="min-w-0 break-keep">
                                    {l.name}
                                    {variable.has(l.id) && (
                                      <span className="ml-1.5 text-xs border border-line text-muted rounded px-1 py-0.5">
                                        변동
                                      </span>
                                    )}
                                    <span className="block text-muted tabular-nums">
                                      × {qtyText(l.qty, l.unit ?? catalog?.items.find((x) => x.id === l.id)?.unit)}
                                    </span>
                                  </span>
                                  {editing ? (
                                    <label className="flex items-center gap-1.5 shrink-0">
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        aria-label={`${l.name} 단가`}
                                        value={editDraft[l.id] ?? ""}
                                        placeholder="단가"
                                        onFocus={(e) => e.currentTarget.select()}
                                        onChange={(e) => {
                                          const t = e.target.value.replace(/[^\d]/g, "");
                                          setEditDraft((d) => ({
                                            ...d,
                                            [l.id]: t === "" ? "" : Number(t).toLocaleString("ko-KR"),
                                          }));
                                        }}
                                        className="w-28 h-11 border border-line rounded-[var(--radius)] bg-surface px-3 text-right text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-accent"
                                      />
                                      <span className="text-muted">원</span>
                                    </label>
                                  ) : (
                                    <span className="text-right tabular-nums shrink-0">
                                      {p === undefined ? (
                                        <span className="text-muted">단가 없음</span>
                                      ) : (
                                        <>
                                          <span className="font-semibold">{won(p * l.qty)}</span>
                                          <span className="block text-muted">@{p.toLocaleString("ko-KR")}</span>
                                        </>
                                      )}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                      {editing ? (
                        <div className="mt-3">
                          {editError && <p className="mb-2 text-sm text-accent font-semibold">{editError}</p>}
                          <p className="mb-3 text-sm text-muted break-keep">
                            거래명세서의 실제 단가로 고쳐 주세요. 비용 화면에도 고친 금액이 반영돼요.
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setEditId(null)}
                              className="h-11 border border-line rounded-[var(--radius)] text-sm font-semibold"
                            >
                              취소
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEdit(o)}
                              disabled={editSaving}
                              className="h-11 bg-accent text-on-accent rounded-[var(--radius)] text-sm font-semibold disabled:opacity-60"
                            >
                              {editSaving ? "저장하는 중…" : "단가 저장"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-sm text-muted">{formatTime(o.createdAt)}</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => startEdit(o)}
                              className="border border-line rounded-[var(--radius)] px-3 py-2.5 text-sm font-semibold"
                            >
                              단가 고치기
                            </button>
                            <button
                              type="button"
                              onClick={() => reorder(o)}
                              className="bg-accent text-on-accent rounded-[var(--radius)] px-4 py-2.5 text-sm font-semibold"
                            >
                              다시 담기
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
