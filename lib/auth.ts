import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Accepts the key from the x-app-key header, an Authorization: Bearer header, or ?key=. */
export function authorized(req: Request): boolean {
  const expected = process.env.APP_KEY;
  if (!expected) return false;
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
  const msg = process.env.APP_KEY ? "Wrong or missing key" : "APP_KEY is not set on the server";
  return Response.json({ error: msg }, { status: 401 });
}
