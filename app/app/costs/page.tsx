import type { Metadata } from "next";
import CostsApp from "./CostsApp";

// 비용 보기 (/app/costs). 근거 문서: service-prd.md Phase 3
export const metadata: Metadata = {
  title: "비용 · 우기파스타 통합발주",
};

export default function Page() {
  return <CostsApp />;
}
