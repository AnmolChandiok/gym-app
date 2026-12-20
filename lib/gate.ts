import "server-only";
import { getPresence, kvGet, kvSet, loadState } from "./db";
import { todayIST } from "./dates";
import { gymDates } from "./compute";
import { gymDecision } from "./plan";
import { narkandaView } from "./narkanda";
import type { AppState } from "./types";

export type GateApp = "instagram" | "youtube";
export const GATE_APPS: GateApp[] = ["instagram", "youtube"];
export type Opens = Record<GateApp, number>;

const opensKey = (date: string) => `gym:opens:${date}`;

/** Times each app was opened today (counted by the Shortcuts gate automation). */
export async function opensToday(date = todayIST()): Promise<Opens> {
  const o = (await kvGet<Partial<Opens>>(opensKey(date)).catch(() => null)) ?? {};
  return { instagram: o.instagram ?? 0, youtube: o.youtube ?? 0 };
}

export async function countOpen(app: GateApp, date = todayIST()): Promise<Opens> {
  const o = await opensToday(date);
  o[app] += 1;
  await kvSet(opensKey(date), o, 3 * 86400).catch(() => {});
  return o;
}

/** Whether the gym gate is locked right now, and the line it says. */
export async function gateState(s?: AppState): Promise<{ locked: boolean; line: string; until: string | null }> {
  const st = s ?? (await loadState());
  const today = todayIST();
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = hm.split(":").map(Number);
  const now = h + m / 60;
  const p = await getPresence();
  const atGym = !!p.arrivedAt && p.loggedFor !== today;
  const gymDone = gymDates(st).includes(today);
  const gymDay = gymDecision(st, today).gym;
  const v = narkandaView(st, today);
  if (now >= 23 || now < 5) return { locked: true, line: `Raat ${hm}. Feed band. So ja, subah gym. ${v.daysLeft} din Narkanda.`, until: "05:00" };
  if (gymDay && !gymDone && !atGym && now < 21) {
    const until = now < 10 ? "10 baje tak gym window khuli hai" : "aaj 9 baje tak mauka hai";
    return { locked: true, line: `Gym pehle, phone baad mein. ${until}. Check in karte hi sab khul jayega.`, until: "check-in" };
  }
  const why = gymDone ? "Gym ho gaya. Khula hai, par limit mein." : atGym ? "Gym pe hai. Workout pe dhyan." : "Rest day. Khula hai.";
  return { locked: false, line: why, until: null };
}
