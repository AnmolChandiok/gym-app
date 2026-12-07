import "server-only";
import { gymDates } from "./compute";
import { loadState } from "./db";
import { todayIST } from "./dates";
import { dayOf } from "./program";
import { sessionPlan } from "./compute";
import { sendToAll } from "./push";

const bar = (n: number, of = 8) => "▰".repeat(n) + "▱".repeat(of - n);

/**
 * A Blinkit-style "live" tracker made of normal notifications: every step uses the same tag, so
 * an iPhone that supports it replaces the previous one in place instead of stacking.
 */
export async function liveGymTracker(gapMs = 12_000) {
  const s = await loadState();
  const today = todayIST();
  const plan = sessionPlan(s, today);
  const day = dayOf(plan.day);
  const first = day.exercises[0]?.name.replace(/\s*\(.*?\)/, "") ?? "warm-up";
  const done = gymDates(s).includes(today);
  const tag = `live-gym-${Date.now().toString(36)}`;
  const steps = [
    { title: "🛵 Gym order confirmed", body: `${bar(1)}  Order placed\nDay ${plan.day} · ${day.title}\nArriving at Cult Rajouri in ~25 min` },
    { title: "🛵 Packing your workout", body: `${bar(3)}  Shoes, bottle, towel\nArriving in ~15 min · bahana cancel, order nahi` },
    { title: "🛵 Out for delivery", body: `${bar(6)}  Rider: tu 🏃\nArriving in ~5 min · Cult Rajouri Garden` },
    { title: done ? "✅ Delivered · gym day logged" : "✅ Delivered at Cult", body: `${bar(8)}  Shuru kar: ${first}\n${done ? "Aaj ka gym day already +1 hai 💪" : "Check-in karte hi gym day +1"}` },
  ];
  const results: { step: number; sent: number }[] = [];
  for (let i = 0; i < steps.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, gapMs));
    const r = await sendToAll({ ...steps[i], url: "/", tag });
    results.push({ step: i + 1, sent: r.sent });
  }
  return results;
}
