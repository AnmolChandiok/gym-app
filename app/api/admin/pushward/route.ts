import { authorized, unauthorized } from "@/lib/auth";
import { kvDel, kvGet, kvSet } from "@/lib/db";
import { forgetPushwardKey, liveUsage, pushwardKey, pushwardMe, PushwardError, SECRETS_KEY } from "@/lib/pushward";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET → is PushWard set up, and how many Live Activity updates are used this month (never returns the key). */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const key = await pushwardKey();
  if (!key) return Response.json({ set: false });
  const me = await pushwardMe().catch((e: PushwardError) => ({ error: e.message }));
  return Response.json({
    set: true,
    source: process.env.PUSHWARD_KEY ? "vercel" : "dashboard",
    ok: !("error" in me),
    error: "error" in me ? me.error : undefined,
    usage: "error" in me ? null : liveUsage(me),
  });
}

/** POST {"key": "…"} → check the key with PushWard, then store it server-side. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const key = typeof b.key === "string" ? b.key.trim() : "";
  if (!/^[\w.:-]{16,300}$/.test(key)) return Response.json({ error: "That doesn't look like a PushWard key." }, { status: 400 });
  try {
    await pushwardMe(key);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  await kvSet(SECRETS_KEY, { ...((await kvGet<Record<string, string>>(SECRETS_KEY)) ?? {}), pushward: key });
  forgetPushwardKey();
  return Response.json({ ok: true });
}

/** DELETE → remove the key saved from the dashboard. */
export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();
  const s = (await kvGet<Record<string, string>>(SECRETS_KEY)) ?? {};
  delete s.pushward;
  if (Object.keys(s).length) await kvSet(SECRETS_KEY, s);
  else await kvDel(SECRETS_KEY);
  forgetPushwardKey();
  return Response.json({ ok: true });
}
