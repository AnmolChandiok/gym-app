import { createHash } from "node:crypto";
import { authorized, unauthorized } from "@/lib/auth";
import { listPlan, listPush, listSent, loadState, removePush } from "@/lib/db";
import { addDays, todayIST } from "@/lib/dates";
import BANK from "@/lib/messages";
import { planNotifications } from "@/lib/notify";
import { pushConfigured } from "@/lib/push";

export const dynamic = "force-dynamic";

const SLOT_LABELS: Record<string, string> = {
  morning: "Wake-up", weigh: "Monday weigh-in", cheat: "Cheat meal unlocked", breakfast: "Breakfast protein", water: "Water",
  gap: "Gym gap warning", coach: "Coach lesson", lunch: "Lunch protein", walk: "Walk", gym: "Gym day", rest: "Recovery day",
  dinner: "Dinner protein", close: "Close the day", sleep: "Sleep",
  aiGymAM: "AI gym push · morning", aiGymPM: "AI gym push · evening", aiMid: "AI check-in · midday",
  focusArrive: "Focus · got home", focusEvening: "Focus · evening (home only)", focusLate: "Focus · late (home only)", focusNight: "Focus · night (home only)", plusone: "+1 gym day", presence: "+1 gym day", test: "Test", custom: "Custom",
};

/** Everything the notifications dashboard shows. */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const s = await loadState();
  const date = todayIST();
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = t.split(":").map(Number);
  const now = h * 60 + m;
  const opts = { essentialsOnly: s.settings.essentialsOnly, home: true };
  const [phones, history, plan] = await Promise.all([listPush(), listSent(200), listPlan()]);
  // The 15-minute sender runs on the quarter hour (Vercel may start it up to 15 min later).
  const nextRun = Math.ceil((now + 1) / 15) * 15;
  const sentToday = history.filter((x) => x.date === date);
  const planned = planNotifications(s, date, opts).map((n) => {
    const log = sentToday.find((x) => x.slot === n.id);
    const status = log ? (log.sent > 0 ? "sent" : "failed") : now >= n.at + 90 ? "missed" : now >= n.at ? "due" : "upcoming";
    return { ...n, label: SLOT_LABELS[n.slot] ?? SLOT_LABELS[n.slot.replace(/\d+$/, "")] ?? n.slot, status, sentAt: log?.at ?? null };
  });
  const dailySlots = ["morning", "breakfast", "water", "coach", "lunch", "walk", "gym", "rest", "dinner", "close", "sleep"];
  const skipped = dailySlots.filter((k) => !planned.some((p) => p.slot === k) && !(k === "gym" && planned.some((p) => p.slot === "rest")) && !(k === "rest" && planned.some((p) => p.slot === "gym")));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(date, i);
    return { date: d, count: planNotifications(s, d, opts).length };
  });
  return Response.json({
    date,
    time: t,
    configured: pushConfigured,
    reminders: s.settings.reminders,
    essentialsOnly: s.settings.essentialsOnly,
    ai: {
      on: s.settings.aiNotify,
      spice: s.settings.aiSpice,
      ready: !!process.env.GEMINI_API_KEY,
      push: { on: s.settings.aiPushOn, perWindow: s.settings.aiPushPerWindow, am: [s.settings.aiAmFrom, s.settings.aiAmTo], pm: [s.settings.aiPmFrom, s.settings.aiPmTo], midday: s.settings.aiMidday, personal: s.settings.aiPersonal },
    },
    phones: phones
      .map((p) => ({
        id: createHash("sha256").update(p.endpoint).digest("hex").slice(0, 16),
        label: p.label ?? (p.endpoint.includes("push.apple.com") ? "iPhone (older entry)" : p.endpoint.includes("googleapis.com") ? "Chrome (older entry)" : "Browser (older entry)"),
        service: new URL(p.endpoint).hostname.replace(/^.*?(push\.apple\.com|googleapis\.com|mozilla\.com|windows\.com).*$/, "$1"),
        added: p.added,
      }))
      .sort((a, b) => (a.added < b.added ? 1 : -1)),
    today: planned,
    skipped: skipped.map((k) => SLOT_LABELS[k] ?? k),
    week,
    history: history.slice(0, 100).map((x) => ({ ...x, label: SLOT_LABELS[x.slot] ?? SLOT_LABELS[x.slot.replace(/\d+$/, "")] ?? x.slot })),
    nextRun: `${String(Math.floor(nextRun / 60) % 24).padStart(2, "0")}:${String(nextRun % 60).padStart(2, "0")}`,
    plan: plan.slice(0, 20),
    settings: { proteinTarget: s.settings.proteinTarget, kcalTarget: s.settings.kcalTarget, waterTarget: s.settings.waterTarget, stepsTarget: s.settings.stepsTarget, gymPerWeek: s.settings.gymPerWeek, gymTime: s.settings.gymTime, goalWeight: s.settings.goalWeight, goalDate: s.settings.goalDate },
    library: Object.entries(BANK)
      .map(([k, v]) => ({ slot: k, label: SLOT_LABELS[k] ?? k, messages: v.length }))
      .sort((a, b) => b.messages - a.messages),
  });
}

/** Remove one phone (by the short id shown on the dashboard). */
export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  if (typeof b?.id !== "string") return Response.json({ error: "Missing id" }, { status: 400 });
  const match = (await listPush()).find((p) => createHash("sha256").update(p.endpoint).digest("hex").slice(0, 16) === b.id);
  if (!match) return Response.json({ error: "Not found" }, { status: 404 });
  await removePush(match.endpoint);
  return Response.json({ ok: true });
}
