// Gemini 호출 공통 (Phase 4 추천, Phase 6 사진 단가 읽기)
// 다른 AI로 바꾸고 싶으면 이 파일의 generateJson만 교체하면 된다.
// 키(GEMINI_API_KEY)는 서버 환경변수에서만 읽는다. 화면 코드·NEXT_PUBLIC_ 변수에 넣지 않는다.

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

export class GeminiError extends Error {
  constructor(
    message: string,
    public code: "NO_KEY" | "AI_FAIL",
  ) {
    super(message);
  }
}

// 기본 모델이 붐비면(503·429·5xx·시간 초과) 가벼운 모델로 한 번 더 시도한다
const MODELS = [process.env.GEMINI_MODEL || "gemini-flash-latest", "gemini-flash-lite-latest"];

export async function generateJson<T>(parts: GeminiPart[], schema: object, timeoutMs = 12_000): Promise<T> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("no key", "NO_KEY");
  const base = process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com"; // 테스트용으로만 바꾼다
  let lastError: Error | null = null;
  for (const model of [...new Set(MODELS)]) {
    const res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json", responseSchema: schema },
      }),
    }).catch((e: Error) => e);
    if (res instanceof Error) {
      lastError = res;
      continue;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      lastError = new GeminiError(`gemini ${model} ${res.status}: ${text.slice(0, 300)}`, "AI_FAIL");
      if (res.status === 429 || res.status >= 500) continue;
      throw lastError;
    }
    const data = await res.json();
    const text: string =
      data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new GeminiError("AI 응답을 읽지 못했어요", "AI_FAIL");
    }
  }
  throw lastError instanceof GeminiError ? lastError : new GeminiError(String(lastError ?? "AI 실패"), "AI_FAIL");
}
