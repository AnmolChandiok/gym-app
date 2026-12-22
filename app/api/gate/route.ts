import { authorized, unauthorized } from "@/lib/auth";
import { kvGet, kvSet, loadState } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { narkandaView } from "@/lib/narkanda";
import { countOpen, gateState, GATE_APPS, type GateApp } from "@/lib/gate";

export const dynamic = "force-dynamic";

/**
 * The gym gate, for an iPhone Shortcuts automation: "When Instagram (or YouTube) is opened → ask
 * this URL; if it says LOCK, speak the message and open the Gym app instead".
 *
 * GET /api/gate?app=instagram|youtube  (header x-app-key)  →  plain text, first word OPEN or LOCK, then a message.
 *   LOCK on a gym day until the gym is checked in (5 AM to 9 PM), and every night 11 PM to 5 AM.
 *   Every call with ?app counts one open of that app for today (the Control widget shows them).
 *   Each LOCK is counted per day too. ?peek=1 reads the state without counting.
 */
export async function GET(req: Request) {
  if (!authorized(req, { link: true })) return unauthorized();
  const url = new URL(req.url);
  const peek = url.searchParams.get("peek") === "1";
  const appParam = (url.searchParams.get("app") ?? "").toLowerCase();
  const app = (GATE_APPS as string[]).includes(appParam) ? (appParam as GateApp) : null;
  const s = await loadState();
  const today = todayIST();
  const v = narkandaView(s, today);
  const g = await gateState(s);
  const opens = app && !peek ? await countOpen(app, today) : null;
  const opened = opens && app ? ` Aaj ${app === "instagram" ? "Instagram" : "YouTube"} ${opens[app]} baar khola.` : "";

  if (!g.locked) {
    return new Response(`OPEN\n${g.line}${opened}`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }

  const k = `gym:gate:${today}`;
  let n = (await kvGet<number>(k).catch(() => null)) ?? 0;
  if (!peek) {
    n += 1;
    await kvSet(k, n, 2 * 86400).catch(() => {});
  }
  const tail = n > 1 ? ` Aaj ${n} baar try kiya. ${v.year.kgLeft} kg abhi baaki hain.` : ` ${v.year.kgLeft} kg abhi baaki hain.`;
  return new Response(`LOCK\n${g.line}${tail}`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
