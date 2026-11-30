import "server-only";

/**
 * Free Gemini models, most accurate first. Each has its own daily free limit, so when one runs
 * out (429) or isn't available on this key (404), the next one answers. Override with
 * GEMINI_MODELS="model-a,model-b" in Vercel if Google renames them.
 */
const DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"];

// Models Google said were overloaded (503) recently, skipped for 2 minutes so replies stay quick.
const busyUntil = new Map<string, number>();

export function models(): string[] {
  const env = process.env.GEMINI_MODELS?.split(",").map((m) => m.trim()).filter(Boolean);
  return env?.length ? env : DEFAULT_MODELS;
}

export type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
export interface Turn {
  role: "user" | "model";
  parts: Part[];
}

export class CoachError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export interface AskOpts {
  /** JSON Schema (OpenAPI subset): Gemini replies with JSON matching it. */
  schema?: object;
  models?: string[];
  temperature?: number;
  maxTokens?: number;
  perModelMs?: number;
}

/** Quick models first: for short jobs like notifications, where speed matters more than depth. */
export const FAST_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.6-flash", "gemini-flash-latest"];

/** Ask Gemini, falling through the model list. Returns the reply and which model gave it. */
export async function ask(system: string, contents: Turn[], budgetMs = 52_000, opts: AskOpts = {}): Promise<{ text: string; model: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new CoachError("Coach isn't set up yet: add GEMINI_API_KEY in Vercel → Settings → Environment Variables, then redeploy.", 503);
  let lastErr = "";
  let allLimited = true;
  // Vercel stops the function at 60 s; give each model at most 14 s and stop trying at ~52 s.
  const deadline = Date.now() + budgetMs;
  const all = opts.models ?? models();
  const fresh = all.filter((m) => (busyUntil.get(m) ?? 0) < Date.now());
  for (const model of fresh.length ? fresh : all) {
    const left = deadline - Date.now();
    if (left < 4_000) break;
    let res: Response;
    try {
      res = await fetch(`${process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com"}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents,
          generationConfig: {
            temperature: opts.temperature ?? 0.7,
            maxOutputTokens: opts.maxTokens ?? 1500,
            ...(opts.schema ? { responseMimeType: "application/json", responseSchema: opts.schema } : {}),
          },
        }),
        signal: AbortSignal.timeout(Math.min(opts.perModelMs ?? 14_000, left)),
      });
    } catch (e) {
      lastErr = `${model}: ${(e as Error).message}`;
      allLimited = false;
      continue;
    }
    if (res.ok) {
      const j = await res.json();
      const text: string = (j.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("").trim();
      if (text) return { text, model };
      lastErr = `${model}: empty reply (${j.candidates?.[0]?.finishReason ?? j.promptFeedback?.blockReason ?? "unknown"})`;
      allLimited = false;
      continue;
    }
    const body = await res.text().catch(() => "");
    if (res.status === 400 && /API key/i.test(body)) throw new CoachError("Gemini rejected the API key. Check GEMINI_API_KEY in Vercel.", 502);
    if (res.status !== 429) allLimited = false;
    if (res.status === 503) {
      lastErr = "Google's free models are busy right now";
      busyUntil.set(model, Date.now() + 120_000);
    }
    if (res.status !== 503) lastErr = `${model}: ${res.status} ${body.slice(0, 200)}`;
    // 404 (not on this key), 429 (daily/minute limit), 5xx (busy): try the next model.
  }
  if (allLimited) throw new CoachError("Coach has used today's free limit on every model. It resets at 1:30 PM India time.", 429);
  throw new CoachError(`Coach couldn't answer right now (${lastErr}). Try again in a minute.`, 502);
}
