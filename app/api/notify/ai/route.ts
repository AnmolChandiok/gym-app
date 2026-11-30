import { authorized, unauthorized } from "@/lib/auth";
import { loadState } from "@/lib/db";
import { daysBetween, todayIST } from "@/lib/dates";
import { pick, planNotifications } from "@/lib/notify";
import { aiRewrite } from "@/lib/notify-ai";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST {"slot"?, "spice"?} → {"original":{title,body}, "ai":{title,body,model}|null}
 * What Gemini would send for a notification right now (nothing is sent).
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const s = await loadState();
  const date = todayIST();
  const planned = planNotifications(s, date);
  const slot = typeof b.slot === "string" && b.slot ? b.slot : (planned[Math.floor(Math.random() * planned.length)]?.slot ?? "morning");
  const vars = {
    name: s.settings.name,
    target: s.settings.proteinTarget,
    need: 25,
    since: 4,
    left: 40,
    protein: 0,
    water: 0,
    waterTarget: s.settings.waterTarget,
    steps: "0",
    stepsLeft: String(s.settings.stepsTarget),
    month: 4,
    week: 1,
    weekTarget: s.settings.gymPerWeek,
    streak: 1,
  };
  const original = planned.find((n) => n.slot === slot) ?? pick(slot, daysBetween("2026-01-01", date), vars) ?? { title: "Gym", body: "Time to move." };
  const ai = await aiRewrite(slot, { title: original.title, body: original.body }, s, date, { spice: Number(b.spice) || undefined });
  return Response.json({ slot, original: { title: original.title, body: original.body }, ai });
}
