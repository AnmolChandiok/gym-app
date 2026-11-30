import { authorized } from "@/lib/auth";
import { claimReminder, loadState, releaseReminder } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { pushConfigured, sendToAll } from "@/lib/push";
import { dueNotifications } from "@/lib/notify";
import { handlePresence } from "@/lib/presence";
import { aiRewrite } from "@/lib/notify-ai";
import { listSent } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called by the Vercel schedule every 15 minutes (see vercel.json).
 * Vercel sends `Authorization: Bearer $CRON_SECRET`. Also accepts the app key, for testing.
 */
export async function GET(req: Request) {
  const cron = process.env.CRON_SECRET;
  const fromScheduler = !!cron && req.headers.get("authorization") === `Bearer ${cron}`;
  if (!fromScheduler && !(process.env.APP_KEY && authorized(req))) return new Response("Unauthorized", { status: 401 });

  // Gym stays: log a gym day once a stay reaches 15 minutes (even with no reminders on).
  const presence = await handlePresence("check");

  const s = await loadState();
  if (!s.settings.reminders) return Response.json({ presence, skipped: "reminders off" });
  if (!pushConfigured) return Response.json({ skipped: "push keys not set" });

  const date = todayIST();
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = t.split(":").map(Number);
  const due = dueNotifications(s, date, h * 60 + m, { essentialsOnly: s.settings.essentialsOnly });
  const results = [];
  const recent = s.settings.aiNotify ? (await listSent(30).catch(() => [])).map((x) => `${x.title} — ${x.body}`) : [];
  for (const r of due) {
    if (!(await claimReminder(date, r.id))) continue; // already sent (or another run is sending it)
    // Gemini writes a fresh version with today's numbers; the library message is the fallback.
    const ai = s.settings.aiNotify ? await aiRewrite(r.slot, r, s, date, { recent }) : null;
    const msg = ai ?? r;
    const res = await sendToAll({ title: msg.title, body: msg.body, url: r.url, tag: r.id });
    if (!res.sent) await releaseReminder(date, r.id); // nothing delivered: let the next run retry
    if (ai) recent.unshift(`${ai.title} — ${ai.body}`);
    results.push({ id: r.id, ai: ai?.model ?? null, ...res });
  }
  return Response.json({ date, time: t, presence, due: due.map((r) => r.id), sent: results });
}
