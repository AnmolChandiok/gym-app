import "server-only";
import { getPresence, loadState, setGym, setPresence } from "./db";
import { gymDaysInMonth } from "./compute";
import { todayIST } from "./dates";
import { sendToAll } from "./push";
import { DWELL_MIN, type Presence } from "./types";
import { plusOneMessage } from "./notify";
import { aiRewrite } from "./notify-ai";
import { gymLive } from "./live";

const MIN = 60_000;
const STALE = 3 * 60 * MIN; // an arrival older than this without any sign of you is forgotten

export type PresenceEvent = "arrive" | "here" | "leave" | "check";

export interface PresenceResult {
  atGym: boolean;
  arrivedAt?: number;
  minutesLeft?: number;
  logged?: boolean; // a gym day was logged by this call
  alreadyLogged?: boolean;
  gymDaysThisMonth?: number;
}

/**
 * Logs a gym day once you've been at the gym for 15 minutes.
 * - "arrive"/"here": you're at the gym now (Shortcuts arrival automation, or the open app).
 * - "leave": you left; it counts if you stayed 15+ minutes.
 * - "check": the 15-minute scheduler; logs a stay that reached 15 minutes with no "leave" yet.
 */
export async function handlePresence(event: PresenceEvent, now = Date.now()): Promise<PresenceResult> {
  const p: Presence = await getPresence();
  const today = todayIST();
  if (p.arrivedAt && p.lastSeen && now - p.lastSeen > STALE) {
    p.arrivedAt = undefined;
    p.lastSeen = undefined;
  }

  let justArrived = false;
  if (event === "arrive" || event === "here") {
    if (!p.arrivedAt) {
      p.arrivedAt = now;
      justArrived = true;
    }
    p.lastSeen = now;
  }

  const stayed = p.arrivedAt ? (now - p.arrivedAt) / MIN : 0;
  let logged = false;
  const shouldLog = !!p.arrivedAt && stayed >= DWELL_MIN && p.loggedFor !== today;

  if (shouldLog) {
    const s = await loadState();
    if (!s.gym.includes(today)) {
      await setGym(today, true);
      logged = true;
      const after = { ...s, gym: [...s.gym, today] };
      const n = gymDaysInMonth(after, today);
      const lib = plusOneMessage(after, today);
      const base = { title: lib?.title ?? "+1 gym day 💪", body: lib?.body ?? `Cult pe ${Math.round(stayed)} min, gym day log ho gaya. Is mahine ${n}.` };
      const m = (after.settings.aiNotify && (await aiRewrite("plusone", base, after, today, { extra: { gymDaysThisMonth: n, minutesAtGym: Math.round(stayed) } }))) || base;
      await sendToAll({
        title: m.title,
        body: m.body,
        url: "/",
        tag: "presence",
      }).catch(() => {});
      await gymLive("logged");
    }
    p.loggedFor = today;
  }

  if (event === "leave") {
    if (p.arrivedAt) await gymLive("leave", { minutes: Math.round(stayed) });
    p.arrivedAt = undefined;
    p.lastSeen = undefined;
  }
  await setPresence(p);
  // Lock Screen Live Activity (PushWard): starts when you reach Cult.
  if (justArrived) await gymLive("arrive", { arrivedAt: p.arrivedAt });

  const s = logged ? await loadState() : null;
  return {
    atGym: !!p.arrivedAt,
    arrivedAt: p.arrivedAt,
    minutesLeft: p.arrivedAt && p.loggedFor !== today ? Math.max(0, Math.ceil(DWELL_MIN - stayed)) : undefined,
    logged,
    alreadyLogged: p.loggedFor === today,
    gymDaysThisMonth: s ? gymDaysInMonth(s, today) : undefined,
  };
}
