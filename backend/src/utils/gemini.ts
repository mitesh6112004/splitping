// Standard generateContent only. Never retry or select a different model.
const freeModels = new Set(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);

async function retryDelay(response: Response): Promise<number | undefined> {
  const header = response.headers.get("Retry-After")?.trim();
  if (header && /^\d+$/.test(header) && Number.isSafeInteger(Number(header))) return Number(header);
  if (header && Number.isFinite(Date.parse(header))) {
    return Math.max(0, Math.ceil((Date.parse(header) - Date.now()) / 1000));
  }
  // Gemini may provide a protobuf duration instead of an HTTP header.
  const body = await response.json().catch(() => null);
  const details = body?.error?.details;
  if (!Array.isArray(details)) return;
  for (const detail of details) {
    const delay = detail?.retryDelay;
    if (typeof delay === "string" && /^\d{1,9}(\.\d+)?s$/.test(delay)) {
      return Math.ceil(Number(delay.slice(0, -1)));
    }
  }
}

export class AIError extends Error {
  constructor(public status: number, message: string, public retryAfter?: number) {
    super(message);
  }
}

export async function generate(prompt: string, media?: { mimeType: string; data: string }) {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  if (!key?.trim()) throw new AIError(503, "AI provider is not configured");
  // The API key alone cannot prove the associated project's billing tier.
  if (process.env.GEMINI_FREE_TIER_CONFIRMED !== "true" || !freeModels.has(model)) {
    throw new AIError(503, "AI disabled until free-tier configuration is confirmed");
  }
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent";
  const signal = AbortSignal.timeout(30000);
  try {
    const parts = media ? [{ text: prompt }, { inlineData: media }] : [{ text: prompt }];
    const response = await fetch(url, {
      method: "POST", signal, redirect: "error",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });
    if (response.status === 429) {
      throw new AIError(429, "AI quota reached. Try later or enter the expense manually.", await retryDelay(response));
    }
    if (!response.ok) throw new AIError(503, "AI provider unavailable");
    const result = await response.json();
    const raw = result?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof raw !== "string") throw new AIError(502, "Invalid AI response");
    const data = JSON.parse(raw);
    if (!data || Array.isArray(data) || typeof data !== "object") {
      throw new AIError(502, "Invalid AI response");
    }
    return data as Record<string, unknown>;
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) {
      throw new AIError(504, "AI request timed out");
    }
    if (error instanceof SyntaxError) throw new AIError(502, "Invalid AI response");
    throw new AIError(503, "AI provider unavailable");
  }
}
