import { authorized, unauthorized } from "@/lib/auth";
import { getPresence, kvGet, kvSet, loadState } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { gymDates } from "@/lib/compute";
import { gymDecision } from "@/lib/plan";
import { narkandaView } from "@/lib/narkanda";

export const dynamic = "force-dynamic";

/**
 * The gym gate, for an iPhone Shortcuts automation: "When Instagram (or YouTube…) is opened → ask
 * this URL; if it says LOCK, show the message and open the Gym app instead".
 *
 * GET /api/gate  (header x-app-key)  →  plain text, first word OPEN or LOCK, then a message.
 *   LOCK on a gym day until the gym is checked in (5 AM to 9 PM), and every night 11 PM to 5 AM.
 *   OPEN once the gym is done or he's at the gym, and on rest days in the day.
 * Each LOCK is counted per day (kept 2 days) so the message and the AI pushes can say it back.
 * ?peek=1 reads the state without counting.
 */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const url = new URL(req.url);
  const peek = url.searchParams.get("peek") === "1";
  const s = await loadState();
  const today = todayIST();
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = hm.split(":").map(Number);
  const now = h + m / 60;
  const p = await getPresence();
  const atGym = !!p.arrivedAt && p.loggedFor !== today;
  const gymDone = gymDates(s).includes(today);
  const gymDay = gymDecision(s, today).gym;
  const v = narkandaView(s, today);

  let lock: string | null = null;
  if (now >= 23 || now < 5) {
    lock = `Raat ${hm}. Feed band. So ja, subah gym. ${v.daysLeft} din Narkanda.`;
  } else if (gymDay && !gymDone && !atGym && now < 21) {
    const until = now < 10 ? "10 baje tak gym window khuli hai" : "aaj 9 baje tak mauka hai";
    lock = `Gym pehle, phone baad mein. ${until}. Check in karte hi sab khul jayega.`;
  }

  if (!lock) {
    const why = gymDone ? "Gym ho gaya. Khula hai, par limit mein." : atGym ? "Gym pe hai. Workout pe dhyan." : "Rest day. Khula hai.";
    return new Response(`OPEN\n${why}`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }

  const k = `gym:gate:${today}`;
  let n = (await kvGet<number>(k).catch(() => null)) ?? 0;
  if (!peek) {
    n += 1;
    await kvSet(k, n, 2 * 86400).catch(() => {});
  }
  const tail = n > 1 ? ` Aaj ${n} baar try kiya. ${v.year.kgLeft} kg abhi baaki hain.` : ` ${v.year.kgLeft} kg abhi baaki hain.`;
  return new Response(`LOCK\n${lock}${tail}`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
