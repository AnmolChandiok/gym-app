import { authorized, linkKey, unauthorized } from "@/lib/auth";
import { getFocus, getHome, homeView, saveFocus } from "@/lib/db";
import { addDays, todayIST } from "@/lib/dates";
import { streakDays } from "@/lib/focus";

export const dynamic = "force-dynamic";

/** GET → {focus, home}. */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const [focus, home] = await Promise.all([getFocus(), getHome()]);
  return Response.json({ focus, home: homeView(home), setup: { lastShortcutAt: home.lastShortcutAt ?? null, lastNudgeCallAt: home.lastNudgeCallAt ?? null, linkKey: linkKey() } });
}

/**
 * POST {"action": "urge"}                 one more urge beaten
 *      {"action": "slip"}                 reset the streak (keeps your best)
 *      {"action": "start", "days": N}     you're already N days in
 *      {"action": "reasons", "text"}      why you're doing this
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const f = await getFocus();
  const today = todayIST();
  const days = streakDays(f);
  if (b.action === "urge") {
    f.urges = (f.urges ?? 0) + 1;
    const on = { ...(f.urgesOn ?? {}), [today]: (f.urgesOn?.[today] ?? 0) + 1 };
    const cutoff = addDays(today, -60);
    f.urgesOn = Object.fromEntries(Object.entries(on).filter(([d]) => d >= cutoff));
  } else if (b.action === "slip") {
    f.best = Math.max(f.best ?? 0, days);
    f.slips = [today, ...(f.slips ?? [])].slice(0, 50);
    f.start = new Date().toISOString();
  } else if (b.action === "start") {
    const n = Math.round(Number(b.days));
    if (!Number.isFinite(n) || n < 0 || n > 3650) return Response.json({ error: "days must be 0–3650" }, { status: 400 });
    f.start = new Date(Date.now() - n * 86_400_000).toISOString();
    f.best = Math.max(f.best ?? 0, n);
  } else if (b.action === "reasons") {
    f.reasons = typeof b.text === "string" ? b.text.trim().slice(0, 500) : "";
  } else return Response.json({ error: "Unknown action" }, { status: 400 });
  f.best = Math.max(f.best ?? 0, streakDays(f));
  await saveFocus(f);
  return Response.json({ focus: f });
}
