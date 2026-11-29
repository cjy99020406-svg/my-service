"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

export default function LoginForm() {
  const params = useSearchParams();
  const raw = params.get("next") ?? "/app";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/app";

  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "들어가지 못했어요. 다시 시도해 주세요.");
      // 로그인 전 받아둔 이동 정보(리다이렉트)가 남지 않게 새로 불러온다
      window.location.replace(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "들어가지 못했어요.");
      setLoading(false);
    }
  };

  return (
    <main className="flex-1">
      <header className="border-b border-line bg-surface">
        <div className="max-w-3xl mx-auto px-5 md:px-8 py-4">
          <Link href="/" className="font-bold">
            우기파스타 통합발주
          </Link>
        </div>
      </header>
      <div className="max-w-md mx-auto px-5 md:px-8 py-16">
        <h1 className="text-2xl font-bold break-keep">점장님 전용이에요</h1>
        <p className="mt-2 text-sm text-muted leading-relaxed break-keep">
          세 지점 점장님께 공유된 비밀번호를 입력해 주세요. 이 기기에서는 한 번만 입력하면 돼요.
        </p>
        <form onSubmit={submit} className="mt-8 flex flex-col gap-3">
          <label htmlFor="pw" className="text-sm font-semibold">
            비밀번호
          </label>
          <input
            id="pw"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            className="h-11 border border-line rounded-[var(--radius)] bg-surface px-3 text-base focus:outline-none focus:ring-2 focus:ring-accent"
          />
          {error && <p className="text-sm text-accent font-semibold break-keep">{error}</p>}
          <button
            type="submit"
            disabled={!password || loading}
            className="mt-2 h-12 bg-accent text-on-accent rounded-[var(--radius)] font-semibold disabled:opacity-60"
          >
            {loading ? "확인하는 중…" : "들어가기"}
          </button>
        </form>
      </div>
    </main>
  );
}
