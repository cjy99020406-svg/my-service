import type { Metadata } from "next";
import ManageApp from "./ManageApp";

// 품목·발주처·발주 묶음 관리 (/app/manage). 근거 문서: service-prd.md Phase 5
export const metadata: Metadata = {
  title: "관리 · 우기파스타 통합발주",
};

export default function Page() {
  return <ManageApp />;
}
