import type { Metadata } from "next";
import PricesApp from "./PricesApp";

// 단가 입력 (/app/prices). 근거 문서: service-prd.md Phase 3
export const metadata: Metadata = {
  title: "단가 · 우기파스타 통합발주",
};

export default function Page() {
  return <PricesApp />;
}
