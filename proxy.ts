import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, isAuthorized } from "./app/lib/auth";

// 본 서비스(/app)와 발주 기록 API는 비밀번호를 입력한 기기에서만 열린다. 소개 페이지(/)는 공개.
export async function proxy(request: NextRequest) {
  if (await isAuthorized(request.cookies.get(AUTH_COOKIE)?.value)) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "비밀번호를 먼저 입력해 주세요." }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/app", "/app/:path*", "/api/orders/:path*", "/api/prices/:path*", "/api/costs/:path*", "/api/recommend/:path*", "/api/catalog/:path*", "/api/extract-prices/:path*"],
};
