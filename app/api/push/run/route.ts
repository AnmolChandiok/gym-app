import { authorized } from "@/lib/auth";
import { claimReminder, getHome, kvGet, kvSet, loadState, releaseReminder, setHome } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { pushConfigured, sendToAll } from "@/lib/push";
import { dueNotifications } from "@/lib/notify";
import { handlePresence } from "@/lib/presence";
import { liveGymTracker } from "@/lib/live";
import { aiRewrite } from "@/lib/notify-ai";
import { listSent } from "@/lib/db";
import { mailWatchdog } from "@/lib/sms";
import { narkandaFallback, narkandaView } from "@/lib/narkanda";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called by the Vercel schedule every 15 minutes (see vercel.json).
 * Vercel sends `Authorization: Bearer $CRON_SECRET`. Also accepts the app key, for testing.
 */
export async function GET(req: Request) {
  const started = Date.now();
  // Stop claiming new reminders near the 60 s limit: one claimed but never sent would be lost
  // for the day. Anything skipped here is picked up by the next run.
  const timeLeft = () => 60_000 - (Date.now() - started);
  const cron = process.env.CRON_SECRET;
  const fromScheduler = !!cron && req.headers.get("authorization") === `Bearer ${cron}`;
  if (!fromScheduler && !(process.env.APP_KEY && authorized(req))) return new Response("Unauthorized", { status: 401 });

  // Gym stays: log a gym day once a stay reaches 15 minutes (even with no reminders on).
  const presence = await handlePresence("check");

  // One-off reminders (e.g. "set up the Groq key at 11 AM"): sent once when their time comes,
  // even if regular reminders are switched off.
  const oneoffSent = await sendOneOffs();

  const s = await loadState();
  if (!s.settings.reminders) return Response.json({ presence, oneoffSent, skipped: "reminders off" });
  if (!pushConfigured) return Response.json({ skipped: "push keys not set" });

  // The Gmail order check went quiet: say so once a day.
  await mailWatchdog().catch(() => false);

  const date = todayIST();
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = t.split(":").map(Number);
  // Focus reminders only go out while you're at home (s.home comes from the home geofence).
  const due = dueNotifications(s, date, h * 60 + m, { essentialsOnly: s.settings.essentialsOnly, home: !!s.home?.atHome, atGym: !!presence.atGym });
  const results = [];
  const recent = (await listSent(30).catch(() => [])).map((x) => `${x.title} — ${x.body}`);
  const home = await getHome();
  let focusSent = false;
  let aiSent = false;
  const lastAi = (await kvGet<number>("gym:aipush:last").catch(() => null)) ?? 0;
  for (const r of due) {
    if (timeLeft() < 20_000) {
      results.push({ id: r.id, skipped: "out of time; next run" });
      continue;
    }
    // AI-only gym pushes: written by Gemini from all your data, never a library message.
    // One per run, 30+ minutes apart; if Gemini can't write it, the next run tries again.
    if (r.aiOnly) {
      if (aiSent || Date.now() - lastAi < 30 * 60_000) continue;
      if (!(await claimReminder(date, r.id))) continue;
      let ai: { title: string; body: string; model: string } | null = await aiRewrite(r.slot, r, s, date, { recent, id: r.id });
      // Narkanda pushes: if Gemini still can't write one 40 minutes after its time, send a fixed one.
      if (!ai && r.slot === "aiNark" && h * 60 + m - r.at >= 40) ai = { ...narkandaFallback(narkandaView(s, date), r.index ?? 0), model: "fallback" };
      if (!ai) {
        await releaseReminder(date, r.id);
        results.push({ id: r.id, ai: null, skipped: "Gemini didn't answer; will retry" });
        continue;
      }
      const res = await sendToAll({ title: ai.title, body: ai.body, url: r.url, tag: r.id });
      if (!res.sent) await releaseReminder(date, r.id);
      else {
        aiSent = true;
        await kvSet("gym:aipush:last", Date.now());
        // The latest Narkanda push is also the line on the Narkanda card and widgets.
        if (r.slot === "aiNark") await kvSet("gym:narkanda:line", { title: ai.title, body: ai.body, at: Date.now() });
        recent.unshift(`${ai.title} — ${ai.body}`);
      }
      results.push({ id: r.id, ai: ai.model, ...res });
      continue;
    }
    // Focus reminders: one per run, and at least 45 minutes after the last one.
    const isFocus = r.slot.startsWith("focus");
    if (isFocus && (focusSent || (home.lastFocusAt && Date.now() - home.lastFocusAt < 45 * 60_000))) continue;
    if (!(await claimReminder(date, r.id))) continue; // already sent (or another run is sending it)
    // Gemini writes a fresh version with today's numbers; the library message is the fallback.
    const ai = s.settings.aiNotify ? await aiRewrite(r.slot, r, s, date, { recent }) : null;
    const msg = ai ?? r;
    const res = await sendToAll({ title: msg.title, body: msg.body, url: r.url, tag: r.id });
    if (!res.sent) await releaseReminder(date, r.id); // nothing delivered: let the next run retry
    if (ai) recent.unshift(`${ai.title} — ${ai.body}`);
    if (isFocus && res.sent) {
      focusSent = true;
      await setHome({ ...(await getHome()), lastFocusAt: Date.now() });
    }
    results.push({ id: r.id, ai: ai?.model ?? null, ...res });
  }
  return Response.json({ date, time: t, presence, home: !!s.home?.atHome, due: due.map((r) => r.id), sent: results });
}

interface OneOff {
  id: string;
  at: string; // ISO time to send at
  title: string;
  body: string;
  url?: string;
  tag?: string; // same tag = the phone replaces the earlier notification (a "live" update)
  live?: boolean; // play the 4-step Blinkit-style gym tracker instead of one message
  sent?: string; // ISO time it went out
}

/** Send one-off reminders whose time has come (kept in KV "gym:oneoff", last 20). */
async function sendOneOffs() {
  if (!pushConfigured) return 0;
  const list = (await kvGet<OneOff[]>("gym:oneoff").catch(() => null)) ?? [];
  const due = list.filter((x) => !x.sent && Date.parse(x.at) <= Date.now() && Date.now() - Date.parse(x.at) < 6 * 3600_000);
  if (!due.length) return 0;
  let n = 0;
  for (const x of due) {
    if (x.live) {
      x.sent = new Date().toISOString();
      await kvSet("gym:oneoff", list.slice(-20)); // mark first: the tracker takes ~40 s
      const steps = await liveGymTracker();
      if (steps.some((st) => st.sent)) n++;
      continue;
    }
    const r = await sendToAll({ title: x.title, body: x.body, url: x.url ?? "/dashboard", tag: x.tag ?? `oneoff-${x.id}` });
    if (r.sent) {
      x.sent = new Date().toISOString();
      n++;
    }
  }
  await kvSet("gym:oneoff", list.slice(-20));
  return n;
}
