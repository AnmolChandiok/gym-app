import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Optional password. If APP_KEY is not set (the default), anyone on your Wi-Fi can open the app.
 * To require one, put APP_KEY=yourpassword in a file named .env.local in the app folder.
 * Accepts the key from the x-app-key header or Authorization: Bearer.
 * Routes that must work from a pasted link (Shortcuts, <img> tags) pass { link: true }: they also
 * take ?key=, preferably the link key (linkKey()), so the real password never has to sit in a URL.
 */
export function authorized(req: Request, opts: { link?: boolean; mail?: boolean } = {}): boolean {
  const expected = process.env.APP_KEY;
  // On your PC a password is optional. On Vercel and Cloudflare the link is public, so it is required.
  if (!expected) return !HOSTED();
  const ip = clientIp(req);
  if (blocked(ip)) return false;
  const auth = req.headers.get("authorization");
  const header = req.headers.get("x-app-key") ?? (auth?.startsWith("Bearer ") ? auth.slice(7) : null);
  const query = opts.link ? new URL(req.url).searchParams.get("key") : null;
  // An old link may still carry the real password; it keeps working on link routes only.
  const ok = header !== null ? same(header, expected) || (!!opts.mail && same(header, mailKey())) : query !== null && (same(query, linkKey()) || same(query, expected));
  if (!ok) failed(ip);
  return ok;
}

/** A key for pasted links: derived from APP_KEY, useless on every other route. */
export function linkKey(): string {
  const k = process.env.APP_KEY;
  if (!k) return "";
  return createHmac("sha256", k).update("gym-link-v1").digest("base64url").slice(0, 24);
}

/** The key inside the Google mail script. It can only hand in mails (POST /api/mail), never read anything. */
export function mailKey(): string {
  const k = process.env.APP_KEY;
  if (!k) return "";
  return createHmac("sha256", k).update("gym-mail-v1").digest("base64url").slice(0, 24);
}

const HOSTED = () => !!process.env.VERCEL || !!process.env.CLOUDFLARE_TEST;

function same(got: string, want: string) {
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Guessing protection: 10 wrong tries from one address in 15 minutes blocks it for 15 minutes.
// Kept in memory, so it covers one server instance at a time; a long random APP_KEY is the real lock.
const WINDOW = 15 * 60_000;
const MAX_FAILS = 10;
const fails = new Map<string, { n: number; since: number }>();
function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "?";
}
function blocked(ip: string) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.since > WINDOW) {
    fails.delete(ip);
    return false;
  }
  return f.n >= MAX_FAILS;
}
function failed(ip: string) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.since > WINDOW) fails.set(ip, { n: 1, since: Date.now() });
  else f.n++;
  if (fails.size > 1000) fails.clear();
}

export function unauthorized() {
  const error =
    !process.env.APP_KEY && HOSTED()
      ? "Set APP_KEY in the hosting settings, then redeploy"
      : "Wrong or missing password";
  return Response.json({ error }, { status: 401 });
}
