"use client";

import { useState } from "react";
import { COMPARE_VENDORS, MAX_PRICE, compareVendorsFor, won, type Catalog } from "../data";

// 명세서·주문내역 사진으로 단가 채우기 (Phase 6 B)
// 사진을 폰에서 줄여 서버로 보내면 Gemini가 품목·단가를 읽어 우리 품목과 짝지어 준다.
// 여기서는 단가 칸에 "채우기"만 하고, 저장은 단가 화면의 저장 버튼으로 한다.

export type ImportEntry = { itemId: string; price: number; compareVendor?: string };

type Line = { read: string; price: number; itemId: string | null; checked: boolean };

// 긴 변 1600px, JPEG로 줄인다 (서버 요청 크기 제한·속도)
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("사진을 열지 못했어요."));
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function PhotoImport({ catalog, onApply }: { catalog: Catalog; onApply: (e: ImportEntry[]) => void }) {
  const [open, setOpen] = useState(false);
  const [vendorId, setVendorId] = useState("cj");
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pasted, setPasted] = useState("");

  // 이 발주처에서 살 수 있는 품목 (CJ·식봄은 서로 비교 품목 포함)
  const candidates = catalog.items.filter(
    (it) => it.vendor === vendorId || (COMPARE_VENDORS.includes(vendorId) && COMPARE_VENDORS.includes(it.vendor)),
  );

  const pick = async (file: File | undefined) => {
    if (!file) return;
    await read(async () => ({ image: await shrink(file) }));
  };

  const read = async (payload: () => Promise<{ image?: string; text?: string }>) => {
    setState("loading");
    setError(null);
    setLines([]);
    try {
      const res = await fetch("/api/extract-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(await payload()), vendorId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "사진을 읽지 못했어요.");
      const got: Line[] = (d.lines ?? []).map((l: Omit<Line, "checked">) => ({ ...l, checked: !!l.itemId }));
      if (got.length === 0) throw new Error("사진에서 품목과 단가를 찾지 못했어요. 글씨가 잘 보이게 다시 찍어 주세요.");
      setLines(got);
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "사진을 읽지 못했어요.");
      setState("idle");
    }
  };

  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const ready = lines.filter((l) => l.checked && l.itemId);

  const apply = () => {
    const entries: ImportEntry[] = [];
    for (const l of ready) {
      const it = catalog.items.find((x) => x.id === l.itemId);
      if (!it) continue;
      if (it.vendor === vendorId) entries.push({ itemId: it.id, price: l.price });
      else if (compareVendorsFor(it.vendor).includes(vendorId))
        entries.push({ itemId: it.id, price: l.price, compareVendor: vendorId });
    }
    onApply(entries);
    setOpen(false);
    setState("idle");
    setLines([]);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-12 border border-ink rounded-[var(--radius)] bg-surface font-semibold"
      >
        명세서·주문내역으로 단가 넣기 (사진·붙여넣기)
      </button>
    );
  }

  return (
    <section className="bg-surface border border-ink rounded-[var(--radius)] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold">사진·주문내역으로 단가 넣기</h2>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted">
          닫기
        </button>
      </div>
      <p className="text-sm text-muted break-keep">
        거래명세서나 주문 화면을 찍거나, 주문내역 글자를 복사해 붙여넣으면 AI가 품목과 단가(부가세 포함)를 읽어요.
        확인한 뒤 채우고, 아래 저장을 눌러 주세요.
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">어느 곳 사진인가요?</span>
        <select
          value={vendorId}
          onChange={(e) => {
            setVendorId(e.target.value);
            setLines([]);
            setState("idle");
          }}
          className="h-11 border border-line rounded-[var(--radius)] bg-surface px-3 text-base focus:outline-none focus:ring-2 focus:ring-accent"
        >
          {catalog.vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label
        className={`h-12 inline-flex items-center justify-center rounded-[var(--radius)] font-semibold cursor-pointer ${
          state === "loading" ? "bg-bg text-muted" : "bg-accent text-on-accent"
        }`}
      >
        {state === "loading" ? "AI가 사진을 읽는 중… (10초쯤)" : lines.length ? "다른 사진 고르기" : "사진 찍기 / 고르기"}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={state === "loading"}
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">또는 주문내역 글자 붙여넣기</span>
        <textarea
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          rows={4}
          placeholder="사이트 주문내역 화면을 길게 눌러 전체 선택 → 복사 → 여기에 붙여넣기"
          className="border border-line rounded-[var(--radius)] bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <button
          type="button"
          disabled={!pasted.trim() || state === "loading"}
          onClick={() => read(async () => ({ text: pasted }))}
          className="h-11 border border-ink rounded-[var(--radius)] font-semibold disabled:opacity-40"
        >
          {state === "loading" ? "AI가 읽는 중…" : "붙여넣은 글자 읽기"}
        </button>
      </div>
      {error && <p className="text-sm text-accent font-semibold break-keep">{error}</p>}

      {lines.length > 0 && (
        <>
          <ul className="divide-y divide-line border-t border-line">
            {lines.map((l, i) => (
              <li key={i} className="py-2.5 flex flex-col gap-1.5">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={l.checked}
                    onChange={(e) => update(i, { checked: e.target.checked })}
                    className="w-5 h-5 accent-[var(--accent)]"
                  />
                  <span className="min-w-0 break-keep">
                    사진: <b>{l.read}</b> · {won(l.price)}
                  </span>
                </label>
                <div className="flex items-center gap-2 pl-7">
                  <select
                    aria-label={`${l.read} 짝지을 품목`}
                    value={l.itemId ?? ""}
                    onChange={(e) => update(i, { itemId: e.target.value || null, checked: !!e.target.value })}
                    className="flex-1 min-w-0 h-10 border border-line rounded-[var(--radius)] bg-surface px-2 text-sm"
                  >
                    <option value="">우리 품목 아님 (건너뛰기)</option>
                    {candidates.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name}
                        {it.vendor !== vendorId ? " (비교 가격)" : ""}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label={`${l.read} 단가`}
                    value={l.price.toLocaleString("ko-KR")}
                    onChange={(e) => {
                      const n = Number(e.target.value.replace(/[^\d]/g, "") || 0);
                      update(i, { price: Math.min(n, MAX_PRICE) });
                    }}
                    className="w-24 h-10 border border-line rounded-[var(--radius)] bg-surface px-2 text-right text-sm tabular-nums"
                  />
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={apply}
            disabled={ready.length === 0}
            className="h-12 bg-ink text-surface rounded-[var(--radius)] font-semibold disabled:opacity-40"
          >
            단가 칸에 채우기 ({ready.length}개)
          </button>
          <p className="text-xs text-muted break-keep">AI가 잘못 읽을 수 있어요. 금액과 짝지은 품목을 꼭 확인해 주세요.</p>
        </>
      )}
    </section>
  );
}
