import type { Metadata } from "next";
import ClientOrderApp from "./ClientOrderApp";

// 본 서비스 (/app). 근거 문서: service-prd.md Phase 1
export const metadata: Metadata = {
  title: "오늘 발주 · 우기파스타 통합발주",
};

export default function Page() {
  return <ClientOrderApp />;
}
