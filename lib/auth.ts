import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Optional password. If APP_KEY is not set (the default), anyone on your Wi-Fi can open the app.
 * To require one, put APP_KEY=yourpassword in a file named .env.local in the app folder.
 * Accepts the key from the x-app-key header, Authorization: Bearer, or ?key=.
 */
export function authorized(req: Request): boolean {
  const expected = process.env.APP_KEY;
  // On your PC a password is optional. On Vercel the link is public, so it is required.
  if (!expected) return !process.env.VERCEL;
  const url = new URL(req.url);
  const auth = req.headers.get("authorization");
  const got =
    req.headers.get("x-app-key") ??
    (auth?.startsWith("Bearer ") ? auth.slice(7) : null) ??
    url.searchParams.get("key") ??
    "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unauthorized() {
  const error =
    !process.env.APP_KEY && process.env.VERCEL
      ? "Set APP_KEY in Vercel → Settings → Environment Variables, then redeploy"
      : "Wrong or missing password";
  return Response.json({ error }, { status: 401 });
}
