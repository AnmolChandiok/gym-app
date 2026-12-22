import "server-only";
import { gymDates } from "./compute";
import { loadState } from "./db";
import { todayIST } from "./dates";
import { dayOf } from "./program";
import { sessionPlan } from "./compute";
import { sendToAll } from "./push";
import { endLive, pushwardKey, startLive, updateLive, type LiveContent } from "./pushward";
import { gymDaysInMonth } from "./compute";
import type { AppState } from "./types";

const APP_URL = () => {
  const host = process.env.APP_HOST || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return host ? `https://${host}/` : "https://gym-app-bay-zeta.vercel.app/";
};
const ICON = "figure.strengthtraining.traditional";
const ORANGE = "#E8834F";
const GREEN = "#34C759";
const STEP_LABELS = ["Pahunch gaya", "Warm-up", "Workout", "Gym day +1"];
const secs = (ms: number) => Math.floor(ms / 1000);

/** Today's activity slug, e.g. "gym-20261207". */
const gymSlug = (today: string) => `gym-${today.replace(/-/g, "")}`;

function todayLine(s: AppState, today: string) {
  const plan = sessionPlan(s, today);
  const day = dayOf(plan.day);
  const first = day.exercises[0]?.name.replace(/\s*\(.*?\)/, "") ?? "warm-up";
  return { plan, day, first, subtitle: `Day ${plan.day} · ${day.title}` };
}

/**
 * Real Live Activity for a gym visit (only when PushWard is set up; otherwise does nothing).
 * arrive → bar fills for 15 min on the phone → gym day logged → leave → "done" card, then it goes.
 */
export async function gymLive(event: "arrive" | "logged" | "leave", info: { arrivedAt?: number; minutes?: number } = {}) {
  if (!(await pushwardKey())) return false;
  const s = await loadState();
  const today = todayIST();
  const slug = gymSlug(today);
  const { subtitle, first } = todayLine(s, today);
  const base = { template: "steps" as const, icon: ICON, subtitle, total_steps: 4, step_labels: STEP_LABELS, tap_action: { url: APP_URL(), foreground: true } };
  try {
    if (event === "arrive") {
      const start = info.arrivedAt ?? Date.now();
      const already = gymDates(s).includes(today);
      await startLive(
        slug,
        "Gym live",
        already
          ? { ...base, accent_color: GREEN, current_step: 4, progress: 1, state: `Aaj ka gym day already +1 ✓ · shuru kar: ${first}` }
          : { ...base, accent_color: ORANGE, current_step: 1, state: `Cult pe pahunch gaya · 15 min mein gym day +1`, live_progress: true, start_date: secs(start), end_date: secs(start + 15 * 60_000) },
        { priority: 9, stale_ttl: 3 * 3600 },
      );
    } else if (event === "logged") {
      const n = gymDaysInMonth(s, today);
      await updateLive(slug, { ...base, accent_color: GREEN, current_step: 4, progress: 1, live_progress: false, state: `Gym day +1 ✓ · is mahine ${n}`, subtitle: `${subtitle} · ab ${first} se shuru` }, { sound: "default" });
    } else {
      const n = gymDaysInMonth(s, today);
      const mins = info.minutes ? ` · ${info.minutes} min` : "";
      await endLive(slug, { ...base, accent_color: GREEN, current_step: 4, progress: 1, live_progress: false, state: `Workout done 💪${mins}`, completion_message: `Is mahine ${n} gym days. Kal bhi aana hai.` }, 20 * 60);
    }
    return true;
  } catch (e) {
    console.error("gymLive", event, (e as Error).message);
    return false;
  }
}

/** The Blinkit-style test as a real Live Activity (5 updates of the free 250 a month). */
async function liveTestPushward(gapMs: number) {
  const s = await loadState();
  const today = todayIST();
  const { subtitle, first } = todayLine(s, today);
  const slug = `test-${Date.now().toString(36)}`;
  const now = Date.now();
  const base = { template: "steps" as const, icon: "bicycle", subtitle, total_steps: 4, step_labels: ["Order placed", "Packing", "On the way", "Delivered"], accent_color: ORANGE, tap_action: { url: APP_URL(), foreground: true } };
  const steps: Partial<LiveContent>[] = [
    { current_step: 2, state: "Packing your workout · shoes, bottle, towel", live_progress: true, start_date: secs(now), end_date: secs(now + 4 * gapMs) },
    { current_step: 3, state: "Out for delivery · rider: tu 🏃" },
    { current_step: 4, progress: 1, live_progress: false, accent_color: GREEN, state: `Delivered at Cult ✅ · shuru kar: ${first}` },
  ];
  const out: { step: number; sent: number }[] = [];
  await startLive(slug, "Gym order", { ...base, current_step: 1, state: "Gym order confirmed 🛵 · arriving in ~25 min" }, { priority: 9 });
  out.push({ step: 1, sent: 1 });
  for (let i = 0; i < steps.length; i++) {
    await new Promise((r) => setTimeout(r, gapMs));
    const last = i === steps.length - 1;
    if (last) await endLive(slug, { ...base, ...steps[i], completion_message: "Bahana cancel, order delivered." }, 10 * 60);
    else await updateLive(slug, { ...base, ...steps[i] });
    out.push({ step: i + 2, sent: 1 });
  }
  return out;
}

const bar = (n: number, of = 8) => "▰".repeat(n) + "▱".repeat(of - n);

/**
 * A Blinkit-style "live" tracker made of normal notifications: every step uses the same tag, so
 * an iPhone that supports it replaces the previous one in place instead of stacking.
 */
export async function liveGymTracker(gapMs = 12_000): Promise<{ step: number; sent: number; via?: string }[]> {
  // Real Live Activity when PushWard is set up; otherwise the notification version below.
  if (await pushwardKey()) {
    try {
      return (await liveTestPushward(gapMs)).map((x) => ({ ...x, via: "pushward" }));
    } catch (e) {
      console.error("live test via PushWard", (e as Error).message);
    }
  }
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
