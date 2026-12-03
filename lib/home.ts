import "server-only";
import { claimReminder, getHome, homeView, loadState, releaseReminder, setHome, type HomeState } from "./db";
import { todayIST } from "./dates";
import { focusMessage } from "./notify";
import { aiRewrite } from "./notify-ai";
import { pushConfigured, sendToAll } from "./push";

export type HomeEvent = "arrive" | "here" | "leave";

const nowMinutesIST = () => {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * Home geofence. iPhone Shortcuts "Arrive Home"/"Leave Home" automations (works with the app
 * closed) and the open app both report here. Getting home after the focus time sends one
 * focus reminder straight away; the rest come from the 15-minute sender while you're home.
 */
export async function handleHome(event: HomeEvent, via: "shortcut" | "app" = "shortcut") {
  const h: HomeState = await getHome();
  const now = Date.now();
  if (via === "shortcut") h.lastShortcutAt = Date.now();
  if (event === "leave") {
    await setHome({ ...h, atHome: false, since: undefined, lastSeen: undefined });
    return { atHome: false, sent: false };
  }
  const wasHome = homeView(h, now).atHome;
  const next: HomeState = { ...h, atHome: true, via: h.atHome && h.via === "shortcut" && via === "app" ? "shortcut" : via, lastSeen: now, since: wasHome ? h.since : now };
  await setHome(next);

  // First time home this evening, after the focus time: one reminder now.
  let sent = false;
  const s = await loadState();
  const st = s.settings;
  const date = todayIST();
  if (st.focusOn && st.focusNotify && st.reminders && pushConfigured && nowMinutesIST() >= mins(st.focusFrom) && next.greeted !== date) {
    if (await claimReminder(date, "focusArrive")) {
      const base = focusMessage(s, "focusArrive");
      if (base) {
        const ai = st.aiNotify ? await aiRewrite("focusArrive", base, s, date) : null;
        const m = ai ?? base;
        const r = await sendToAll({ title: m.title, body: m.body, url: "/?go=focus", tag: "focusArrive" });
        sent = r.sent > 0;
        if (!sent) await releaseReminder(date, "focusArrive");
      }
      await setHome({ ...next, greeted: date, lastFocusAt: sent ? Date.now() : next.lastFocusAt });
    }
  }
  return { atHome: true, sent };
}
