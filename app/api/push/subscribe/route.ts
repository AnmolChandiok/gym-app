import { authorized, unauthorized } from "@/lib/auth";
import { addPush, removePush } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Save this phone for reminders. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const body = await req.json().catch(() => null);
  const sub = body?.subscription;
  const ok =
    typeof sub?.endpoint === "string" &&
    sub.endpoint.startsWith("https://") &&
    sub.endpoint.length < 1000 &&
    typeof sub?.keys?.p256dh === "string" &&
    typeof sub?.keys?.auth === "string";
  if (!ok) return Response.json({ error: "Bad subscription" }, { status: 400 });
  await addPush({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, added: new Date().toISOString() });
  return Response.json({ ok: true });
}

/** Stop reminders on this phone. */
export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();
  const body = await req.json().catch(() => null);
  if (typeof body?.endpoint !== "string") return Response.json({ error: "Missing endpoint" }, { status: 400 });
  await removePush(body.endpoint);
  return Response.json({ ok: true });
}
