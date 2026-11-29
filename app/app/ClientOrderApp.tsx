"use client";

import dynamic from "next/dynamic";

// 수량·지점은 이 기기(localStorage)에 저장되고 마감은 이 기기 시각으로 계산하므로 브라우저에서만 그린다.
const OrderApp = dynamic(() => import("./OrderApp"), { ssr: false });

export default function ClientOrderApp() {
  return <OrderApp />;
}
