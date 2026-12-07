import "server-only";
import { kvGet } from "./db";

/**
 * Real iPhone Live Activities (Lock Screen + Dynamic Island) through the PushWard app.
 * A web app can't start a Live Activity itself (that needs ActivityKit in a native app), so
 * PushWard's app does it for us: we send its server a small JSON, it pushes it to the phone.
 * Free plan: 250 Live Activity updates a month (a gym visit uses about 4).
 *
 * The key comes from PUSHWARD_KEY in Vercel, or Dashboard → Live Activities (stored server-side).
 */
const BASE = () => (process.env.PUSHWARD_URL || "https://api.pushward.app").replace(/\/$/, "");
export const SECRETS_KEY = "gym:secrets";

let cached: { key: string | null; at: number } = { key: null, at: 0 };
export async function pushwardKey(): Promise<string | null> {
  if (process.env.PUSHWARD_KEY) return process.env.PUSHWARD_KEY;
  if (Date.now() - cached.at < 60_000) return cached.key;
  const s = await kvGet<{ pushward?: string }>(SECRETS_KEY).catch(() => null);
  cached = { key: s?.pushward?.trim() || null, at: Date.now() };
  return cached.key;
}
export function forgetPushwardKey() {
  cached = { key: null, at: 0 };
}

export class PushwardError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T = unknown>(method: string, path: string, body?: unknown, key?: string | null): Promise<T> {
  const k = key ?? (await pushwardKey());
  if (!k) throw new PushwardError("PushWard isn't set up", 503);
  const r = await fetch(`${BASE()}${path}`, {
    method,
    headers: { authorization: `Bearer ${k}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  }).catch((e) => {
    throw new PushwardError(`PushWard unreachable: ${(e as Error).message}`, 502);
  });
  const text = await r.text();
  if (!r.ok) {
    let msg = text.slice(0, 200);
    try {
      const j = JSON.parse(text);
      msg = j.message || j.error?.message || j.error || msg;
    } catch {}
    throw new PushwardError(r.status === 401 || r.status === 403 ? "PushWard didn't accept the key" : `PushWard ${r.status}: ${msg}`, r.status);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

/** The account and its monthly usage (also how a new key is checked). */
export function pushwardMe(key?: string) {
  return call<Record<string, unknown>>("GET", "/auth/me", undefined, key);
}

/** Live Activity usage this month, if the server reports it. */
export function liveUsage(me: Record<string, unknown>) {
  const used = Object.entries(me).find(([k, v]) => /live_?activit/i.test(k) && /used/i.test(k) && typeof v === "number")?.[1] as number | undefined;
  const limit = Object.entries(me).find(([k, v]) => /live_?activit/i.test(k) && /limit/i.test(k) && typeof v === "number")?.[1] as number | undefined;
  return used === undefined ? null : { used, limit: limit ?? null };
}

/** What the activity shows. Field names follow PushWard's API. */
export interface LiveContent {
  template: "steps" | "generic" | "countdown" | "alert" | "gauge";
  state: string; // the main line
  subtitle?: string;
  icon?: string; // SF Symbol name
  accent_color?: string; // "#rrggbb"
  progress?: number; // 0..1
  total_steps?: number;
  current_step?: number; // 1-based
  step_labels?: string[];
  live_progress?: boolean; // fill the bar on the phone between start_date and end_date
  start_date?: number; // unix seconds
  end_date?: number; // unix seconds
  completion_message?: string;
  tap_action?: { url: string; foreground: boolean };
}

interface Lifecycle {
  priority?: number;
  ended_ttl?: number;
  stale_ttl?: number;
  dismissal_ttl?: number;
}

/** Start (or restart) a Live Activity: create it, then send its first content. */
export async function startLive(slug: string, name: string, content: LiveContent, opts: Lifecycle = {}) {
  await call("POST", "/activities", { slug, name, priority: opts.priority ?? 8, ...ttl(opts) });
  await updateLive(slug, content);
}

/** Change what an activity shows; the phone updates it in place. */
export function updateLive(slug: string, content: Partial<LiveContent>, opts: Lifecycle & { sound?: string } = {}) {
  return call("PATCH", `/activities/${slug}`, { state: "ongoing", content, ...(opts.sound ? { sound: opts.sound } : {}), ...ttl(opts) });
}

/** Finish it with a last screen; it leaves the Lock Screen after `dismissAfter` seconds. */
export function endLive(slug: string, content: Partial<LiveContent>, dismissAfter = 1800) {
  return call("PATCH", `/activities/${slug}`, { state: "ended", content, dismissal_ttl: dismissAfter });
}

function ttl(o: Lifecycle) {
  const out: Lifecycle = {};
  if (o.ended_ttl !== undefined) out.ended_ttl = o.ended_ttl;
  if (o.stale_ttl !== undefined) out.stale_ttl = o.stale_ttl;
  if (o.dismissal_ttl !== undefined) out.dismissal_ttl = o.dismissal_ttl;
  return out;
}
