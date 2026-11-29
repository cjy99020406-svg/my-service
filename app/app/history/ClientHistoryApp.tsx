"use client";

import dynamic from "next/dynamic";

// "다시 담기"가 이 기기(localStorage)를 쓰므로 브라우저에서만 그린다.
const HistoryApp = dynamic(() => import("./HistoryApp"), { ssr: false });

export default function ClientHistoryApp() {
  return <HistoryApp />;
}
