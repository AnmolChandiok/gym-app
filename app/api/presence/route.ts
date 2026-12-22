import { authorized, unauthorized } from "@/lib/auth";
import { handlePresence, type PresenceEvent } from "@/lib/presence";

export const dynamic = "force-dynamic";

/**
 * POST /api/presence {"event":"arrive"|"leave"|"here"}  (header x-app-key)
 * Used by the open app and by iPhone Shortcuts "Arrive"/"Leave" automations.
 * A gym day is logged after 15 minutes at the gym.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  return handle(req, await req.json().catch(() => ({})));
}

async function handle(req: Request, body: Record<string, unknown>) {
  const url = new URL(req.url);
  const ev = String(body?.event ?? url.searchParams.get("event") ?? "");
  if (!["arrive", "here", "leave"].includes(ev)) return Response.json({ error: "event must be arrive, here or leave" }, { status: 400 });
  if ((body?.place ?? url.searchParams.get("place")) === "home") {
    const { handleHome } = await import("@/lib/home");
    const via = (body?.via ?? url.searchParams.get("via")) === "app" ? "app" : "shortcut";
    const h = await handleHome(ev as "arrive" | "here" | "leave", via);
    return Response.json({ ...h, message: h.atHome ? (h.sent ? "Home. Focus reminder sent 🔒" : "Home ✓") : "Left home" });
  }
  const r = await handlePresence(ev as PresenceEvent);
  const message = r.logged
    ? `+1 gym day 💪 ${r.gymDaysThisMonth ?? ""} this month`
    : ev === "leave"
      ? "Left the gym"
      : r.alreadyLogged
        ? "Gym day already logged today ✅"
        : `At the gym — logs in ${r.minutesLeft ?? 15} min`;
  return Response.json({ ...r, message });
}

/** GET ?event=arrive|leave&place=home&key=… works too, so a Shortcut only needs the link pasted. */
export async function GET(req: Request) {
  if (!authorized(req, { link: true })) return unauthorized();
  if (new URL(req.url).searchParams.get("event")) return handle(req, {});
  const { getPresence } = await import("@/lib/db");
  return Response.json(await getPresence());
}
