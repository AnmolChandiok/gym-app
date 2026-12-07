import "server-only";
import { kvGet, kvSet } from "@/lib/db";
import { askBackup, backupKey } from "./backup";

/**
 * Free Gemini models, most accurate first. Each has its own daily free limit (the big Flash models
 * get only ~20 a day), so when one runs out (429) or is overloaded (503) the next one answers.
 * Override with GEMINI_MODELS="model-a,model-b" in Vercel if Google renames them.
 */
const DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"];

/** Quick models (≈1 s): notifications and the "hedge" that answers when a big model is slow. */
export const FAST_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest"];
const isLite = (m: string) => /lite/.test(m);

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
  /** Start a quick model in parallel if the main one hasn't answered after this many ms. */
  hedgeMs?: number;
  /** Start the backup AI (Groq) after this many ms without an answer (default 8 s), or at once if Gemini fails. */
  backupAfterMs?: number;
  /** For testing: use only Gemini or only the backup. */
  only?: "gemini" | "backup";
}

// ---------- which models to skip for now (shared across server instances via KV) ----------
const COOL_KEY = "gym:gemini:cooldown";
let cool: Record<string, number> = {};
let coolLoaded = 0;
async function loadCool() {
  if (Date.now() - coolLoaded < 30_000) return;
  coolLoaded = Date.now();
  cool = { ...cool, ...((await kvGet<Record<string, number>>(COOL_KEY).catch(() => null)) ?? {}) };
}
function coolDown(model: string, ms: number) {
  cool[model] = Math.max(cool[model] ?? 0, Date.now() + ms);
  const now = Date.now();
  const keep = Object.fromEntries(Object.entries(cool).filter(([, t]) => t > now));
  kvSet(COOL_KEY, keep).catch(() => {});
}
const available = (m: string) => (cool[m] ?? 0) < Date.now();

/** "retryDelay": "11484s" in a 429 → ms. Daily limits come back with hours here. */
function retryMs(body: string): number {
  const m = /"retryDelay"\s*:\s*"(\d+)s"/.exec(body);
  if (m) return Math.min(24 * 3600_000, Number(m[1]) * 1000);
  return /PerDay/i.test(body) ? 3 * 3600_000 : 60_000;
}

interface ChainResult {
  text: string;
  model: string;
}
interface ChainState {
  lastErr: string;
  allLimited: boolean;
}

async function chain(list: string[], system: string, contents: Turn[], deadline: number, opts: AskOpts, st: ChainState, signal: AbortSignal): Promise<ChainResult> {
  const key = process.env.GEMINI_API_KEY!;
  for (const model of list) {
    if (signal.aborted) break;
    const left = deadline - Date.now();
    if (left < 3_000) break;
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
        signal: AbortSignal.any([signal, AbortSignal.timeout(Math.min(opts.perModelMs ?? 25_000, left))]),
      });
    } catch (e) {
      if (signal.aborted) break;
      st.lastErr = `${model}: ${(e as Error).message}`;
      st.allLimited = false;
      continue;
    }
    if (res.ok) {
      const j = await res.json();
      const text: string = (j.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("").trim();
      if (text) return { text, model };
      st.lastErr = `${model}: empty reply (${j.candidates?.[0]?.finishReason ?? j.promptFeedback?.blockReason ?? "unknown"})`;
      st.allLimited = false;
      continue;
    }
    const body = await res.text().catch(() => "");
    if (res.status === 400 && /API key/i.test(body)) throw new CoachError("Gemini rejected the API key. Check GEMINI_API_KEY in Vercel.", 502);
    if (res.status === 429) coolDown(model, retryMs(body));
    else st.allLimited = false;
    if (res.status === 503) {
      st.lastErr = "Google's free models are busy right now";
      coolDown(model, 120_000);
    } else if (res.status === 404) coolDown(model, 24 * 3600_000);
    else st.lastErr = `${model}: ${res.status} ${body.slice(0, 200)}`;
  }
  throw new Error("chain exhausted");
}

/**
 * Ask the AI. Gemini first: big models, then a quick one if they're slow (hedgeMs). If Gemini
 * still hasn't answered (backupAfterMs) or every Gemini model has failed, the backup AI (Groq)
 * gets the same prompt and conversation. Whichever answers first wins; the caller never knows.
 * Models that are out of quota or overloaded are skipped until they're back.
 */
export async function ask(system: string, contents: Turn[], budgetMs = 52_000, opts: AskOpts = {}): Promise<{ text: string; model: string }> {
  const hasGemini = !!process.env.GEMINI_API_KEY && opts.only !== "backup";
  const hasBackup = opts.only !== "gemini" && !!(await backupKey());
  if (!hasGemini && !hasBackup)
    throw new CoachError("Coach isn't set up yet: add GEMINI_API_KEY in Vercel → Settings → Environment Variables, then redeploy.", 503);
  await loadCool();
  const deadline = Date.now() + budgetMs;
  const st: ChainState = { lastErr: "", allLimited: true };
  const ctrl = new AbortController();
  const tasks: Promise<ChainResult>[] = [];
  const geminiTasks: Promise<ChainResult>[] = [];

  if (hasGemini) {
    const all = opts.models ?? models();
    let list = all.filter(available);
    if (!list.length) list = all; // everything cooling: try anyway, Google may have reset
    const main = list.filter((m) => !isLite(m));
    const quick = list.filter(isLite);
    const mainTask = main.length ? chain(main, system, contents, deadline, opts, st, ctrl.signal) : null;
    if (mainTask) geminiTasks.push(mainTask);
    if (quick.length) {
      const delay = main.length ? (opts.hedgeMs ?? 4_000) : 0;
      // Start the quick model after the delay, or at once if the big models all fail first.
      const go = Promise.race([new Promise<void>((r) => setTimeout(r, delay)), mainTask ? mainTask.then(() => new Promise<void>(() => {}), () => undefined) : Promise.resolve()]);
      geminiTasks.push(
        go.then(() => {
          if (ctrl.signal.aborted) throw new Error("done");
          return chain(quick, system, contents, deadline, opts, st, ctrl.signal);
        }),
      );
    }
    tasks.push(...geminiTasks);
  }

  if (hasBackup) {
    const wait = hasGemini ? (opts.backupAfterMs ?? 8_000) : 0;
    const geminiFailed = geminiTasks.length ? Promise.allSettled(geminiTasks).then((r) => (r.every((x) => x.status === "rejected") ? undefined : new Promise<void>(() => {}))) : Promise.resolve();
    tasks.push(
      Promise.race([new Promise<void>((r) => setTimeout(r, wait)), geminiFailed]).then(() => {
        if (ctrl.signal.aborted) throw new Error("done");
        return askBackup(system, contents, deadline, opts, ctrl.signal, (m) => !available(m), coolDown).catch((e) => {
          st.lastErr = st.lastErr || `backup: ${(e as Error).message}`;
          throw e;
        });
      }),
    );
  }

  try {
    const r = await Promise.any(tasks);
    ctrl.abort(); // stop the slower one
    return r;
  } catch {
    if (st.allLimited && !hasBackup) throw new CoachError("Coach has used today's free limit on every model. It resets at 1:30 PM India time.", 429);
    throw new CoachError(`Coach couldn't answer right now (${st.lastErr || "no model answered"}). Try again in a minute.`, 502);
  }
}
