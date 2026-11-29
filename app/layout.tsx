import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "우기파스타 통합발주",
  description:
    "흩어진 9곳의 발주처와 요일·마감 규칙을 한 화면에. 우기파스타 3개 지점 점장님을 위한 통합 발주 도구",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
