"use client";

// 목록을 아직 못 받았을 때 보여줄 화면
export function CatalogLoading({ error }: { error: string | null }) {
  return (
    <div className="max-w-3xl mx-auto px-5 md:px-8 pt-8">
      {error ? (
        <div className="bg-surface border border-accent rounded-[var(--radius)] p-6">
          <p className="font-semibold text-accent">{error}</p>
          <p className="mt-1 text-sm text-muted">화면을 새로고침해 주세요.</p>
        </div>
      ) : (
        <p className="text-sm text-muted">불러오는 중…</p>
      )}
    </div>
  );
}
