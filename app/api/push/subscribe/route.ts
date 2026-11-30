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
  const device = typeof body?.device === "string" && /^[a-z0-9-]{8,64}$/i.test(body.device) ? body.device : undefined;
  await addPush({
    endpoint: sub.endpoint,
    keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    added: new Date().toISOString(),
    device,
    label: deviceLabel(req.headers.get("user-agent") ?? ""),
  });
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

function deviceLabel(ua: string) {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows PC" : "Device";
  const br = /CriOS|Chrome\//.test(ua) && !/Edg\//.test(ua) ? "Chrome" : /Edg\//.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "";
  return os === "iPhone" || os === "iPad" ? `${os} Home Screen app` : br ? `${br} on ${os}` : os;
}
