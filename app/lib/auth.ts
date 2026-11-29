// 간단 비밀번호 잠금. 비밀번호는 Vercel 환경변수 APP_PASSWORD에만 둔다 (코드·git에 넣지 않음).
// 로그인하면 비밀번호로 만든 서명값을 httpOnly 쿠키에 넣고, proxy.ts가 매 요청 확인한다.
// 비밀번호를 바꾸면 서명값이 달라져 모든 기기가 다시 로그인해야 한다.

export const AUTH_COOKIE = "wooki_auth";
export const AUTH_MAX_AGE = 60 * 60 * 24 * 365; // 1년

export async function authToken(password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("wooki-order-auth-v1"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

// 길이가 같을 때 시간 차이로 정보가 새지 않게 비교
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isAuthorized(cookieValue: string | undefined): Promise<boolean> {
  const password = process.env.APP_PASSWORD;
  if (!password || !cookieValue) return false; // 비밀번호가 설정 안 됐으면 잠근 채로 둔다
  return safeEqual(cookieValue, await authToken(password));
}
