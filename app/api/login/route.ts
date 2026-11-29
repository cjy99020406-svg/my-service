import { NextResponse } from "next/server";
import { AUTH_COOKIE, AUTH_MAX_AGE, authToken, safeEqual } from "../../lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    return NextResponse.json({ error: "아직 비밀번호가 설정되지 않았어요. 관리자에게 알려 주세요." }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password : "";
  // 틀린 비밀번호를 연달아 시도하기 어렵게 살짝 늦춘다
  await new Promise((r) => setTimeout(r, 400));
  if (!safeEqual(await authToken(password), await authToken(expected))) {
    return NextResponse.json({ error: "비밀번호가 맞지 않아요. 다시 입력해 주세요." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, await authToken(expected), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: AUTH_MAX_AGE,
  });
  return res;
}
