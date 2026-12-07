import "server-only";
import { kvGet } from "@/lib/db";
import type { AskOpts, Turn } from "./gemini";

/**
 * Backup AI: Groq (free tier, ~1,000 requests a day per model, fast). Used automatically when
 * Gemini fails or is slow, with the same system prompt and conversation, so the app can't tell.
 * Any OpenAI-compatible provider works: set BACKUP_BASE_URL / BACKUP_MODELS to switch.
 *
 * The key comes from GROQ_API_KEY in Vercel, or from Dashboard → Backup AI (stored server-side).
 */
const BASE = () => process.env.BACKUP_BASE_URL || "https://api.groq.com/openai/v1";
const TEXT_MODELS = () =>
  process.env.BACKUP_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b", "llama-3.1-8b-instant"];
const VISION_MODELS = () =>
  process.env.BACKUP_VISION_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? ["meta-llama/llama-4-scout-17b-16e-instruct", "meta-llama/llama-4-maverick-17b-128e-instruct"];
const WHISPER = () => process.env.BACKUP_WHISPER_MODEL || "whisper-large-v3-turbo";

export const SECRETS_KEY = "gym:secrets";
let cached: { key: string | null; at: number } = { key: null, at: 0 };

export async function backupKey(): Promise<string | null> {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY;
  if (Date.now() - cached.at < 60_000) return cached.key;
  const s = await kvGet<{ groq?: string }>(SECRETS_KEY).catch(() => null);
  cached = { key: s?.groq?.trim() || null, at: Date.now() };
  return cached.key;
}
export function forgetBackupKey() {
  cached = { key: null, at: 0 };
}

type Content = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];

/** Gemini-style turns → OpenAI-style messages (images become data URLs). */
function toMessages(system: string, contents: Turn[], schema?: object) {
  const sys = schema
    ? `${system}\n\nReply with ONLY a JSON object that matches this JSON Schema (no prose, no code fences):\n${JSON.stringify(schema)}`
    : system;
  const msgs: { role: "system" | "user" | "assistant"; content: Content }[] = [{ role: "system", content: sys }];
  let hasImage = false;
  for (const t of contents) {
    const parts: Exclude<Content, string> = [];
    for (const p of t.parts) {
      if ("text" in p) parts.push({ type: "text", text: p.text });
      else if (p.inline_data.mime_type.startsWith("image/")) {
        hasImage = true;
        parts.push({ type: "image_url", image_url: { url: `data:${p.inline_data.mime_type};base64,${p.inline_data.data}` } });
      }
    }
    const role = t.role === "model" ? "assistant" : "user";
    // Assistant turns and text-only turns as plain strings (widest compatibility).
    const onlyText = parts.every((x) => x.type === "text");
    msgs.push({ role, content: onlyText ? parts.map((x) => (x as { text: string }).text).join("\n") : parts });
  }
  return { msgs, hasImage };
}

export interface BackupResult {
  text: string;
  model: string;
}

/** Ask the backup provider, trying its models in turn. Throws if none answers. */
export async function askBackup(
  system: string,
  contents: Turn[],
  deadline: number,
  opts: AskOpts,
  signal: AbortSignal,
  skip: (m: string) => boolean,
  onLimit: (m: string, ms: number) => void,
): Promise<BackupResult> {
  const key = await backupKey();
  if (!key) throw new Error("no backup key");
  const { msgs, hasImage } = toMessages(system, contents, opts.schema);
  const list = (hasImage ? VISION_MODELS() : TEXT_MODELS()).filter((m) => !skip(`backup:${m}`));
  let lastErr = "no backup model available";
  for (const model of list) {
    if (signal.aborted) break;
    const left = deadline - Date.now();
    if (left < 2_000) break;
    try {
      const res = await fetch(`${BASE()}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          messages: msgs,
          temperature: opts.temperature ?? 0.7,
          max_completion_tokens: Math.max(opts.maxTokens ?? 1500, 600),
          ...(opts.schema ? { response_format: { type: "json_object" } } : {}),
          ...(/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(Math.min(20_000, left))]),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        lastErr = `${model}: ${res.status} ${body.slice(0, 160)}`;
        if (res.status === 429) {
          const m = /try again in ([\d.]+)(ms|s|m)/i.exec(body);
          const ms = m ? Number(m[1]) * (m[2] === "ms" ? 1 : m[2] === "s" ? 1000 : 60_000) : 60_000;
          onLimit(`backup:${model}`, Math.min(ms, 6 * 3600_000));
        } else if (res.status === 404 || res.status === 400) onLimit(`backup:${model}`, res.status === 404 ? 24 * 3600_000 : 60_000);
        if (res.status === 401) throw new Error("backup key rejected");
        continue;
      }
      const j = await res.json();
      let text: string = (j.choices?.[0]?.message?.content ?? "").trim();
      if (opts.schema) text = text.replace(/^```(?:json)?\s*|\s*```$/g, "");
      if (text) return { text, model: `backup:${model}` };
      lastErr = `${model}: empty reply`;
    } catch (e) {
      if (signal.aborted || (e as Error).message === "backup key rejected") throw e;
      lastErr = `${model}: ${(e as Error).message}`;
    }
  }
  throw new Error(lastErr);
}

/** Voice note → text with Whisper on the backup provider (used if Gemini can't transcribe). */
export async function transcribeBackup(mime: string, base64: string): Promise<string> {
  const key = await backupKey();
  if (!key) throw new Error("no backup key");
  const ext = mime.includes("mp4") || mime.includes("m4a") ? "m4a" : mime.includes("webm") ? "webm" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : "mp3";
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(base64, "base64")], { type: mime }), `note.${ext}`);
  form.append("model", WHISPER());
  form.append("response_format", "json");
  form.append("prompt", "Hinglish gym talk: protein, whey, paneer, sets, reps, gym, dinner, kya khaun.");
  const res = await fetch(`${BASE()}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`whisper ${res.status}`);
  const j = await res.json();
  return String(j.text ?? "").trim();
}
