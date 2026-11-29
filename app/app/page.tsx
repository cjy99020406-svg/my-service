import type { Metadata, Viewport } from "next";
import ClientOrderApp from "./ClientOrderApp";

// 본 서비스 (/app). 근거 문서: service-prd.md Phase 1
export const metadata: Metadata = {
  title: "오늘 발주 · 우기파스타 통합발주",
};

// 아이폰 홈 바 영역까지 화면을 쓰고, 하단 고정 바는 safe-area만큼 띄운다
export const viewport: Viewport = { viewportFit: "cover" };

export default function Page() {
  return <ClientOrderApp />;
}
