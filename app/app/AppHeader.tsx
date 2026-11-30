"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const TABS = [
  { href: "/app", label: "발주" },
  { href: "/app/history", label: "기록" },
  { href: "/app/costs", label: "비용" },
  { href: "/app/prices", label: "단가" },
  { href: "/app/manage", label: "관리" },
];

// 본 서비스 공통 상단: 서비스 이름 + 화면 탭
export default function AppHeader({ right }: { right?: ReactNode }) {
  const pathname = usePathname();
  return (
    <header className="border-b border-line bg-surface">
      <div className="max-w-3xl mx-auto px-5 md:px-8 pt-4 flex items-center justify-between gap-3">
        <Link href="/" className="font-bold">
          우기파스타 통합발주
        </Link>
        {right}
      </div>
      <nav aria-label="화면" className="max-w-3xl mx-auto px-5 md:px-8 mt-2 grid grid-cols-5">
        {TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`h-11 inline-flex items-center justify-center text-sm border-b-2 ${
                active ? "border-accent text-ink font-bold" : "border-transparent text-muted"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
