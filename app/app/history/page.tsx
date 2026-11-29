import type { Metadata } from "next";
import ClientHistoryApp from "./ClientHistoryApp";

// 발주 기록 (/app/history). 근거 문서: service-prd.md Phase 2
export const metadata: Metadata = {
  title: "발주 기록 · 우기파스타 통합발주",
};

export default function Page() {
  return <ClientHistoryApp />;
}
