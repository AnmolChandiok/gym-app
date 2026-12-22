import { authorized, unauthorized } from "@/lib/auth";
import { getPresence, kvGet, loadState } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { gymDates } from "@/lib/compute";
import { gymDecision } from "@/lib/plan";
import { narkandaView } from "@/lib/narkanda";

export const dynamic = "force-dynamic";

/**
 * One spoken line for an iPhone Shortcuts time automation ("Speak Text" + "Show Alert"):
 * louder than a notification, and it reads the day as it is right now.
 * GET /api/nudge (header x-app-key) → plain text, one or two short sentences, Roman Hinglish.
 */
export async function GET(req: Request) {
  if (!authorized(req, { link: true })) return unauthorized();
  const s = await loadState();
  const today = todayIST();
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = hm.split(":").map(Number);
  const now = h + m / 60;
  const p = await getPresence();
  const atGym = !!p.arrivedAt && p.loggedFor !== today;
  const done = gymDates(s).includes(today);
  const gymDay = gymDecision(s, today).gym;
  const v = narkandaView(s, today);
  const gate = (await kvGet<number>(`gym:gate:${today}`).catch(() => null)) ?? 0;
  const tries = gate > 0 ? ` Aaj ${gate} baar phone kholne ki koshish ki.` : "";

  let line: string;
  if (atGym) line = "Gym pe hai. Phone rakh, set poora kar.";
  else if (gymDay && !done && now < 10) line = `Gym window ${10 - Math.ceil(now) > 0 ? `${10 - Math.ceil(now)} ghante mein` : "abhi"} band hogi. Shoes pehen, nikal.${tries}`;
  else if (gymDay && !done && now < 21) line = `Aaj gym abhi baaki hai. 9 baje tak ka mauka. ${v.year.kgLeft} kg abhi baaki hain.${tries}`;
  else if (now >= 17 && now < 20.5) line = "Bhookh ka ghanta shuru. Ghar jaake protein, bahar ka kuch nahi.";
  else if (now >= 21) line = `Kitchen band. ${v.daysLeft} din mein Narkanda. Kal subah gym.`;
  else line = `${v.year.kgLeft} kg, ${v.year.daysLeft} din. Aaj ka din clean rakh.`;

  return new Response(line, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
