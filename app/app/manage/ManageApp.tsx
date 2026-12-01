"use client";

import { useEffect, useState } from "react";
import AppHeader from "../AppHeader";
import { CatalogLoading } from "../CatalogGate";
import {
  DAY_NAMES,
  METHOD_OPTIONS,
  newId,
  periodLabel,
  type Catalog,
  type Group,
  type Item,
  type Method,
  type Vendor,
} from "../data";
import { useCatalog } from "../useCatalog";

type Tab = "items" | "vendors" | "groups";

const input =
  "h-11 w-full border border-line rounded-[var(--radius)] bg-surface px-3 text-base focus:outline-none focus:ring-2 focus:ring-accent";
const label = "text-sm font-semibold";
const subtleBtn = "h-10 border border-line rounded-[var(--radius)] px-3 text-sm font-semibold disabled:opacity-40";

function normalize(t: string) {
  return t.replace(/\s+/g, "").toLowerCase();
}

export default function ManageApp() {
  const cat = useCatalog();
  if (!cat.catalog || cat.version === null) {
    return (
      <main className="flex-1">
        <AppHeader />
        <CatalogLoading error={cat.error} />
      </main>
    );
  }
  return (
    <ManageView
      key={cat.version}
      original={cat.catalog}
      version={cat.version}
      onSaved={(c, v) => cat.set({ catalog: c, version: v })}
    />
  );
}

// 품목을 같은 묶음·보관 위치 무리 뒤로 옮긴다 (발주 화면에서 보관 위치별로 이어서 보이게)
function placeItem(items: Item[], item: Item): Item[] {
  const rest = items.filter((x) => x.id !== item.id);
  let at = -1;
  rest.forEach((x, i) => {
    if (x.group === item.group && (x.zone ?? "") === (item.zone ?? "")) at = i;
  });
  if (at === -1) rest.forEach((x, i) => x.group === item.group && (at = i));
  const next = [...rest];
  next.splice(at === -1 ? next.length : at + 1, 0, item);
  return next;
}

function ManageView({
  original,
  version,
  onSaved,
}: {
  original: Catalog;
  version: number;
  onSaved: (c: Catalog, v: number) => void;
}) {
  const [draft, setDraft] = useState<Catalog>(original);
  const [tab, setTab] = useState<Tab>("items");
  const [openId, setOpenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [conflict, setConflict] = useState<{ catalog: Catalog; version: number } | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(original);

  // 저장 안 하고 나가려 하면 한 번 묻는다
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const update = (fn: (c: Catalog) => Catalog) => {
    setMsg(null);
    setDraft((c) => fn(c));
  };

  const save = async () => {
    const blank = draft.items.find((it) => !it.name.trim()) ?? draft.vendors.find((v) => !v.name.trim());
    if (blank) {
      setMsg({ ok: false, text: "이름이 비어 있는 항목이 있어요. 이름을 넣거나 지워 주세요." });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/catalog", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalog: draft, version }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConflict({ catalog: d.catalog, version: d.version });
        setMsg({ ok: false, text: d.error });
        return;
      }
      if (!res.ok) throw new Error(d.error ?? "저장하지 못했어요.");
      onSaved(d.catalog, d.version); // key가 바뀌어 화면이 새 목록으로 다시 그려진다
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "저장하지 못했어요." });
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "items", label: "품목", count: draft.items.length },
    { id: "vendors", label: "발주처", count: draft.vendors.length },
    { id: "groups", label: "발주 묶음", count: draft.groups.length },
  ];

  return (
    <main className="flex-1 pb-[calc(7rem+env(safe-area-inset-bottom))]">
      <AppHeader />
      <div className="max-w-3xl mx-auto px-5 md:px-8 pt-8 flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold">관리</h1>
          <p className="mt-1 text-sm text-muted break-keep">
            여기서 바꾸고 저장하면 세 지점 모든 기기에 바로 반영돼요. 지난 발주 기록은 그대로 남아요.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setOpenId(null);
              }}
              className={`h-11 rounded-[var(--radius)] border text-sm font-semibold ${
                tab === t.id ? "bg-accent text-on-accent border-accent" : "bg-surface border-line"
              }`}
            >
              {t.label} {t.count}
            </button>
          ))}
        </div>

        {tab === "items" && <ItemsTab draft={draft} update={update} openId={openId} setOpenId={setOpenId} />}
        {tab === "vendors" && <VendorsTab draft={draft} update={update} openId={openId} setOpenId={setOpenId} />}
        {tab === "groups" && <GroupsTab draft={draft} update={update} openId={openId} setOpenId={setOpenId} />}
      </div>

      {/* 하단 저장 바 */}
      <div className="fixed bottom-0 inset-x-0 border-t border-line bg-surface">
        <div className="max-w-3xl mx-auto px-5 md:px-8 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-2">
          <p role="status" className={`text-sm break-keep min-w-0 ${msg && !msg.ok ? "text-accent font-semibold" : "text-muted"}`}>
            {msg ? msg.text : dirty ? "바뀐 내용이 있어요" : "바뀐 내용이 없어요"}
          </p>
          <div className="flex gap-2 shrink-0">
            {conflict ? (
              <button
                type="button"
                onClick={() => onSaved(conflict.catalog, conflict.version)}
                className="bg-accent text-on-accent rounded-[var(--radius)] px-4 py-3 font-semibold text-sm"
              >
                새 목록 불러오기
              </button>
            ) : (
              <>
                {dirty && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm("바꾼 내용을 모두 되돌릴까요?")) {
                        setDraft(original);
                        setOpenId(null);
                        setMsg(null);
                      }
                    }}
                    className="border border-line rounded-[var(--radius)] px-3 py-3 text-sm font-semibold"
                  >
                    되돌리기
                  </button>
                )}
                <button
                  type="button"
                  onClick={save}
                  disabled={!dirty || saving}
                  className="bg-accent text-on-accent rounded-[var(--radius)] px-5 py-3 font-semibold text-sm disabled:opacity-40"
                >
                  {saving ? "저장하는 중…" : "저장"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

type TabProps = {
  draft: Catalog;
  update: (fn: (c: Catalog) => Catalog) => void;
  openId: string | null;
  setOpenId: (id: string | null) => void;
};

// ---------- 품목 ----------

function ItemsTab({ draft, update, openId, setOpenId }: TabProps) {
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const q = normalize(search);
  const vendorName = (id: string) => draft.vendors.find((v) => v.id === id)?.name ?? "발주처 없음";

  const addItem = () => {
    const group = groupFilter !== "all" ? groupFilter : draft.groups[0]?.id;
    if (!group) return alert("먼저 발주 묶음을 하나 만들어 주세요.");
    const sameGroup = draft.items.filter((it) => it.group === group);
    const vendor = sameGroup[sameGroup.length - 1]?.vendor ?? draft.vendors[0]?.id;
    if (!vendor) return alert("먼저 발주처를 하나 만들어 주세요.");
    const item: Item = { id: newId("item"), name: "", group, vendor };
    update((c) => ({ ...c, items: placeItem(c.items, item) }));
    setSearch("");
    setOpenId(item.id);
  };

  const groups = draft.groups.filter((g) => groupFilter === "all" || g.id === groupFilter);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="품목 검색"
          aria-label="품목 검색"
          className={`${input} flex-1 min-w-0`}
        />
        <button type="button" onClick={addItem} className="h-11 shrink-0 bg-ink text-surface rounded-[var(--radius)] px-4 text-sm font-semibold">
          + 품목 추가
        </button>
      </div>
      <select
        value={groupFilter}
        onChange={(e) => setGroupFilter(e.target.value)}
        aria-label="발주 묶음 거르기"
        className={input}
      >
        <option value="all">모든 발주 묶음</option>
        {draft.groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.title}
          </option>
        ))}
      </select>

      {groups.map((g) => {
        const items = draft.items.filter(
          (it) => it.group === g.id && (q === "" || normalize(it.name).includes(q) || it.id === openId),
        );
        if (items.length === 0) return null;
        return (
          <div key={g.id} className="bg-surface border border-line rounded-[var(--radius)]">
            <p className="px-4 py-3 font-bold border-b border-line">
              {g.title} <span className="text-sm font-normal text-muted">{items.length}개</span>
            </p>
            <ul className="divide-y divide-line">
              {items.map((it) => (
                <li key={it.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(openId === it.id ? null : it.id)}
                    aria-expanded={openId === it.id}
                    className="w-full px-4 py-2.5 min-h-12 flex items-center justify-between gap-3 text-left"
                  >
                    <span className="min-w-0">
                      <span className={`block break-keep ${it.name ? "" : "text-accent"}`}>
                        {it.name || "새 품목 (이름 필요)"}
                        {it.d2 && <span className="ml-1.5 text-xs border border-line text-muted rounded px-1 py-0.5">D-2</span>}
                      </span>
                      <span className="block text-xs text-muted break-keep">
                        {vendorName(it.vendor)}
                        {it.unit && ` · ${it.unit} 단위`}
                        {it.zone && ` · ${it.zone}`}
                        {it.period && ` · ${periodLabel(it.period)}`}
                      </span>
                    </span>
                    <span className="text-sm text-muted shrink-0">{openId === it.id ? "닫기" : "고치기"}</span>
                  </button>
                  {openId === it.id && <ItemEditor item={it} draft={draft} update={update} onClose={() => setOpenId(null)} />}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function ItemEditor({
  item,
  draft,
  update,
  onClose,
}: {
  item: Item;
  draft: Catalog;
  update: TabProps["update"];
  onClose: () => void;
}) {
  const set = (patch: Partial<Item>, reposition = false) =>
    update((c) => {
      const next = { ...item, ...patch };
      return {
        ...c,
        items: reposition ? placeItem(c.items, next) : c.items.map((x) => (x.id === item.id ? next : x)),
      };
    });
  const zones = [...new Set(draft.items.filter((x) => x.group === item.group && x.zone).map((x) => x.zone!))];
  const zoneListId = `zones-${item.id}`;

  return (
    <div className="px-4 pb-4 pt-1 flex flex-col gap-3 bg-bg border-t border-line">
      <label className="flex flex-col gap-1.5 mt-2">
        <span className={label}>품목 이름</span>
        <input
          value={item.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="예: 우사태"
          autoFocus={!item.name}
          className={input}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1.5">
          <span className={label}>발주처</span>
          <select value={item.vendor} onChange={(e) => set({ vendor: e.target.value })} className={input}>
            {draft.vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={label}>발주 묶음</span>
          <select value={item.group} onChange={(e) => set({ group: e.target.value }, true)} className={input}>
            {draft.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className={label}>보관 위치 (선택)</span>
        <input
          value={item.zone ?? ""}
          list={zoneListId}
          onChange={(e) => set({ zone: e.target.value || undefined })}
          onBlur={() => set({}, true)}
          placeholder="예: 창고 냉동"
          className={input}
        />
        <datalist id={zoneListId}>
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={label}>발주 단위 (선택)</span>
        <input
          value={item.unit ?? ""}
          list="unit-options"
          onChange={(e) => set({ unit: e.target.value || undefined })}
          placeholder="예: kg, 박스 (비우면 개수)"
          className={input}
        />
        <datalist id="unit-options">
          {["kg", "박스", "개", "팩", "통", "봉"].map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={label}>메모 (선택)</span>
        <input
          value={item.note ?? ""}
          onChange={(e) => set({ note: e.target.value || undefined })}
          placeholder="예: 1박스 300개입"
          className={input}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={!!item.d2}
          onChange={(e) => set({ d2: e.target.checked || undefined })}
          className="w-5 h-5 accent-[var(--accent)]"
        />
        D-2 품목 (이틀 전에 주문)
      </label>
      {item.period && <p className="text-sm text-muted">기간 한정: {periodLabel(item.period)}</p>}
      <div className="flex justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (!confirm(`'${item.name || "새 품목"}'을(를) 지울까요? 지난 발주 기록은 그대로 남아요.`)) return;
            update((c) => ({ ...c, items: c.items.filter((x) => x.id !== item.id) }));
            onClose();
          }}
          className={`${subtleBtn} text-accent`}
        >
          품목 지우기
        </button>
        <button type="button" onClick={onClose} className={subtleBtn}>
          닫기
        </button>
      </div>
    </div>
  );
}

// ---------- 발주처 ----------

function VendorsTab({ draft, update, openId, setOpenId }: TabProps) {
  const count = (id: string) => draft.items.filter((it) => it.vendor === id).length;
  const addVendor = () => {
    const v: Vendor = { id: newId("vendor"), name: "", method: "app", methodLabel: "" };
    update((c) => ({ ...c, vendors: [...c.vendors, v] }));
    setOpenId(v.id);
  };
  return (
    <section className="flex flex-col gap-3">
      <button type="button" onClick={addVendor} className="h-11 self-end bg-ink text-surface rounded-[var(--radius)] px-4 text-sm font-semibold">
        + 발주처 추가
      </button>
      <ul className="bg-surface border border-line rounded-[var(--radius)] divide-y divide-line">
        {draft.vendors.map((v) => {
          const n = count(v.id);
          const open = openId === v.id;
          const set = (patch: Partial<Vendor>) =>
            update((c) => ({ ...c, vendors: c.vendors.map((x) => (x.id === v.id ? { ...x, ...patch } : x)) }));
          return (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : v.id)}
                aria-expanded={open}
                className="w-full px-4 py-2.5 min-h-12 flex items-center justify-between gap-3 text-left"
              >
                <span className="min-w-0">
                  <span className={`block font-semibold break-keep ${v.name ? "" : "text-accent"}`}>
                    {v.name || "새 발주처 (이름 필요)"}
                  </span>
                  <span className="block text-xs text-muted break-keep">
                    {v.methodLabel || METHOD_OPTIONS.find((m) => m.value === v.method)?.label} · 품목 {n}개
                    {v.link && " · 링크 있음"}
                    {v.searchUrl && " · 검색 주소 있음"}
                  </span>
                </span>
                <span className="text-sm text-muted shrink-0">{open ? "닫기" : "고치기"}</span>
              </button>
              {open && (
                <div className="px-4 pb-4 pt-1 flex flex-col gap-3 bg-bg border-t border-line">
                  <label className="flex flex-col gap-1.5 mt-2">
                    <span className={label}>발주처 이름</span>
                    <input value={v.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!v.name} className={input} />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className={label}>발주 방식</span>
                    <select value={v.method} onChange={(e) => set({ method: e.target.value as Method })} className={input}>
                      {METHOD_OPTIONS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className={label}>방식 메모 (화면에 보이는 짧은 말, 선택)</span>
                    <input
                      value={v.methodLabel}
                      onChange={(e) => set({ methodLabel: e.target.value })}
                      placeholder="예: 발주퀵 앱"
                      className={input}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className={label}>바로가기 링크 (선택)</span>
                    <input
                      value={v.link ?? ""}
                      onChange={(e) => set({ link: e.target.value || undefined })}
                      placeholder="https://…"
                      inputMode="url"
                      className={input}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className={label}>검색 주소 (선택, 품목 &lsquo;찾기&rsquo; 버튼용)</span>
                    <input
                      value={v.searchUrl ?? ""}
                      onChange={(e) => set({ searchUrl: e.target.value || undefined })}
                      placeholder="https://…?keyword={q}"
                      inputMode="url"
                      className={input}
                    />
                    <span className="text-xs text-muted break-keep">
                      사이트에서 아무 품목이나 검색한 뒤 주소창 주소를 붙여넣고, 검색어 부분을 {"{q}"}로 바꿔요. 비워 두면
                      &lsquo;찾기&rsquo;가 품목 이름을 복사하고 위 링크를 열어요.
                    </span>
                  </label>
                  <div className="flex justify-between items-center gap-2">
                    <button
                      type="button"
                      disabled={n > 0}
                      onClick={() => {
                        if (!confirm(`'${v.name || "새 발주처"}'를 지울까요?`)) return;
                        update((c) => ({ ...c, vendors: c.vendors.filter((x) => x.id !== v.id) }));
                        setOpenId(null);
                      }}
                      className={`${subtleBtn} text-accent`}
                    >
                      발주처 지우기
                    </button>
                    {n > 0 && <span className="text-xs text-muted break-keep">품목 {n}개를 먼저 옮기거나 지워야 해요</span>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------- 발주 묶음 ----------

function GroupsTab({ draft, update, openId, setOpenId }: TabProps) {
  const count = (id: string) => draft.items.filter((it) => it.group === id).length;
  const addGroup = () => {
    const g: Group = { id: newId("group"), title: "새 묶음", days: [1, 2, 3, 4, 5], rule: "" };
    update((c) => ({ ...c, groups: [...c.groups, g] }));
    setOpenId(g.id);
  };
  const move = (i: number, d: number) =>
    update((c) => {
      const gs = [...c.groups];
      const j = i + d;
      if (j < 0 || j >= gs.length) return c;
      [gs[i], gs[j]] = [gs[j], gs[i]];
      return { ...c, groups: gs };
    });

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted break-keep">발주 입력 화면에 이 순서대로 보여요. 화살표로 순서를 바꿀 수 있어요.</p>
      <button type="button" onClick={addGroup} className="h-11 self-end bg-ink text-surface rounded-[var(--radius)] px-4 text-sm font-semibold">
        + 묶음 추가
      </button>
      <ul className="bg-surface border border-line rounded-[var(--radius)] divide-y divide-line">
        {draft.groups.map((g, i) => {
          const n = count(g.id);
          const open = openId === g.id;
          const set = (patch: Partial<Group>) =>
            update((c) => ({ ...c, groups: c.groups.map((x) => (x.id === g.id ? { ...x, ...patch } : x)) }));
          const toggleDay = (d: number) => {
            if (g.days.includes(d)) {
              // 요일을 끄면 그 요일 안내도 지운다
              const dayNotes = { ...(g.dayNotes ?? {}) };
              delete dayNotes[d];
              set({ days: g.days.filter((x) => x !== d), dayNotes });
            } else {
              set({ days: [...g.days, d].sort((a, b) => a - b) });
            }
          };
          const setNote = (d: number, text: string) => {
            const dayNotes = { ...(g.dayNotes ?? {}) };
            if (text) dayNotes[d] = text;
            else delete dayNotes[d];
            set({ dayNotes });
          };
          return (
            <li key={g.id}>
              <div className="flex items-center gap-1 pr-2">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : g.id)}
                  aria-expanded={open}
                  className="flex-1 min-w-0 px-4 py-2.5 min-h-12 text-left"
                >
                  <span className="block font-semibold">{g.title}</span>
                  <span className="block text-xs text-muted break-keep">
                    {g.days.length ? g.days.map((d) => DAY_NAMES[d]).join("·") : "발주 요일 없음"}
                    {g.deadlineHour && ` · ${g.deadlineHour}:00 마감`} · 품목 {n}개
                  </span>
                </button>
                <button type="button" aria-label={`${g.title} 위로`} onClick={() => move(i, -1)} disabled={i === 0} className="w-10 h-10 text-muted disabled:opacity-30">
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`${g.title} 아래로`}
                  onClick={() => move(i, 1)}
                  disabled={i === draft.groups.length - 1}
                  className="w-10 h-10 text-muted disabled:opacity-30"
                >
                  ↓
                </button>
              </div>
              {open && (
                <div className="px-4 pb-4 pt-1 flex flex-col gap-3 bg-bg border-t border-line">
                  <label className="flex flex-col gap-1.5 mt-2">
                    <span className={label}>묶음 이름</span>
                    <input value={g.title} onChange={(e) => set({ title: e.target.value })} className={input} />
                  </label>
                  <div className="flex flex-col gap-1.5">
                    <span className={label}>발주 요일</span>
                    <div className="grid grid-cols-7 gap-1">
                      {DAY_NAMES.map((name, d) => (
                        <button
                          key={name}
                          type="button"
                          aria-pressed={g.days.includes(d)}
                          onClick={() => toggleDay(d)}
                          className={`h-10 rounded-[var(--radius)] border text-sm font-semibold ${
                            g.days.includes(d) ? "bg-ink text-surface border-ink" : "bg-surface border-line text-muted"
                          }`}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex flex-col gap-1.5">
                    <span className={label}>마감 시간</span>
                    <select
                      value={g.deadlineHour ?? ""}
                      onChange={(e) => set({ deadlineHour: e.target.value ? Number(e.target.value) : undefined })}
                      className={input}
                    >
                      <option value="">마감 없음</option>
                      {Array.from({ length: 24 }, (_, h) => h + 1).map((h) => (
                        <option key={h} value={h}>
                          {h}:00 이전
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className={label}>규칙 문구 (발주 화면에 보여요)</span>
                    <input
                      value={g.rule}
                      onChange={(e) => set({ rule: e.target.value })}
                      placeholder="예: 일~목 · 넉넉하게 일수+2"
                      className={input}
                    />
                  </label>
                  {g.days.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className={label}>요일별 안내 (선택, 그 요일에 빨간 안내로 떠요)</span>
                      {g.days.map((d) => (
                        <label key={d} className="flex items-center gap-2">
                          <span className="w-6 text-sm text-muted">{DAY_NAMES[d]}</span>
                          <input
                            value={g.dayNotes?.[d] ?? ""}
                            onChange={(e) => setNote(d, e.target.value)}
                            placeholder="예: 토·월 분량까지 함께 발주해요"
                            className={input}
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-between items-center gap-2">
                    <button
                      type="button"
                      disabled={n > 0}
                      onClick={() => {
                        if (!confirm(`'${g.title}' 묶음을 지울까요?`)) return;
                        update((c) => ({ ...c, groups: c.groups.filter((x) => x.id !== g.id) }));
                        setOpenId(null);
                      }}
                      className={`${subtleBtn} text-accent`}
                    >
                      묶음 지우기
                    </button>
                    {n > 0 && <span className="text-xs text-muted break-keep">품목 {n}개를 먼저 옮기거나 지워야 해요</span>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
