import {
  avgDaily,
  cleanStreak,
  daysSinceGym,
  gymDates,
  latestWeight,
  proteinOn,
  sessionPlan,
  suggest,
  weightTrend,
} from "./compute";
import { addDays, daysBetween, isMonday, weekStart } from "./dates";
import { QUICK_FOODS, type QuickFood } from "./foods";
import { dayOf } from "./program";
import type { AppState } from "./types";

export type IconName =
  | "scale"
  | "moon"
  | "sun"
  | "fork"
  | "drop"
  | "walk"
  | "dumbbell"
  | "note"
  | "bed"
  | "flame"
  | "bolt"
  | "check"
  | "warn"
  | "trend"
  | "calendar"
  | "lock"
  | "heart";

export type Action =
  | { kind: "weigh" }
  | { kind: "sleep" }
  | { kind: "food" }
  | { kind: "water" }
  | { kind: "steps" }
  | { kind: "workout" }
  | { kind: "checkin" }
  | { kind: "clean" }
  | { kind: "task"; id: string };

export type Status = "done" | "now" | "upcoming" | "missed";

export interface PlanItem {
  id: string;
  time: string; // "07:30"
  icon: IconName;
  tint: string; // css color var name
  title: string;
  detail: string;
  status: Status;
  action?: Action;
  progress?: number; // 0..1
  due: number; // minutes after midnight
}

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function nowMinutes(d = new Date()) {
  return d.getHours() * 60 + d.getMinutes();
}

export function timeLabel(t: string) {
  const [h, m] = t.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${ap}` : `${h12} ${ap}`;
}

/** Should today be a gym day? Spreads the weekly target with rest days between. */
export function gymDecision(s: AppState, today: string): { gym: boolean; why: string } {
  const dates = gymDates(s);
  if (dates.includes(today)) return { gym: true, why: "You're checked in today" };
  const target = s.settings.gymPerWeek;
  const ws = weekStart(today);
  const doneThisWeek = dates.filter((d) => d >= ws && d < today).length;
  const daysLeft = 7 - daysBetween(ws, today); // including today
  const need = target - doneThisWeek;
  const last = dates.filter((d) => d < today).at(-1);
  const since = last ? daysBetween(last, today) : 99;

  if (need >= daysLeft) return { gym: true, why: `${need} session${need > 1 ? "s" : ""} left this week, ${daysLeft} day${daysLeft > 1 ? "s" : ""} to do it` };
  if (since >= 3) return { gym: true, why: `${since === 99 ? "No sessions yet" : `${since} days since your last session`} — don't let the gap grow` };
  if (need <= 0) return { gym: false, why: `Weekly target of ${target} done — recovery day` };
  if (since === 1) return { gym: false, why: "Trained yesterday — recovery day" };
  return { gym: true, why: `${doneThisWeek} of ${target} sessions done this week` };
}

/** Cheapest-in-calories combination of quick foods that covers `grams` of protein (max 3 items). */
export function foodsToClose(grams: number): QuickFood[] {
  if (grams <= 0) return [];
  const ranked = [...QUICK_FOODS].filter((f) => f.protein >= 7).sort((a, b) => b.protein / b.kcal - a.protein / a.kcal);
  const out: QuickFood[] = [];
  let left = grams;
  for (const f of ranked) {
    if (left <= 0 || out.length >= 3) break;
    out.push(f);
    left -= f.protein;
  }
  return out;
}

/** Everything to do today, in time order, with live status. */
export function dailyPlan(s: AppState, today: string, now: number): PlanItem[] {
  const st = s.settings;
  const daily = s.daily[today] ?? {};
  const { protein } = proteinOn(s, today);
  const water = daily.water ?? 0;
  const steps = daily.steps ?? 0;
  const gd = gymDecision(s, today);
  const plan = sessionPlan(s, today);
  const raw: { item: Omit<PlanItem, "status" | "due">; at: number; due: number; done: boolean }[] = [];
  const add = (item: Omit<PlanItem, "status" | "due">, at: number, due: number, done: boolean) => {
    raw.push({ item, at, due, done });
  };

  add(
    {
      id: "sleep",
      time: "07:00",
      icon: "moon",
      tint: "--indigo",
      title: "Log last night's sleep",
      detail: daily.sleepHours ? `${daily.sleepHours} h${daily.bedBy11 ? " · in bed by 11 ✓" : ""}` : "Hours slept, and bed by 11?",
      action: { kind: "sleep" },
    },
    mins("06:00"),
    mins("12:00"),
    daily.sleepHours !== undefined,
  );

  if (isMonday(today)) {
    add(
      {
        id: "weigh",
        time: "07:15",
        icon: "scale",
        tint: "--teal",
        title: "Monday weigh-in",
        detail: s.weigh[today] ? `${s.weigh[today].weight} kg${s.weigh[today].waist ? ` · waist ${s.weigh[today].waist} cm` : ""}` : "Before food or water",
        action: { kind: "weigh" },
      },
      mins("06:00"),
      mins("11:00"),
      !!s.weigh[today],
    );
  }

  const meals: [string, string, string, number, number][] = [
    ["breakfast", "07:30", "Breakfast protein", 40, mins("11:00")],
    ["lunch", "13:30", "Lunch protein", 85, mins("16:00")],
    ["dinner", "20:30", "Dinner protein", st.proteinTarget, mins("22:30")],
  ];
  for (const [id, time, title, goal, due] of meals) {
    const short = Math.max(0, goal - protein);
    const fix = foodsToClose(short);
    add(
      {
        id,
        time,
        icon: "fork",
        tint: "--orange",
        title: short > 0 ? `${title}: ${short} g to go` : `${title}: done`,
        detail:
          short <= 0
            ? `${protein} g so far ✓`
            : `${protein}/${goal} g · try ${fix.map((f) => f.label.toLowerCase()).join(" + ")}`,
        action: { kind: "food" },
        progress: Math.min(1, protein / goal),
      },
      mins(time) - 30,
      due,
      protein >= goal,
    );
  }

  add(
    {
      id: "water",
      time: "09:00",
      icon: "drop",
      tint: "--blue",
      title: `Drink ${st.waterTarget} L water`,
      detail: `${water} of ${st.waterTarget} L${(() => {
        const pace = Math.max(0, Math.min(1, (now - mins("08:00")) / (mins("21:00") - mins("08:00"))));
        const behind = Math.round((st.waterTarget * pace - water) * 2) / 2;
        return behind >= 0.5 && water < st.waterTarget ? ` · ${behind} L behind pace` : "";
      })()}`,
      action: { kind: "water" },
      progress: Math.min(1, water / st.waterTarget),
    },
    mins("08:00"),
    mins("22:00"),
    water >= st.waterTarget,
  );

  if (gd.gym) {
    const logged = !!s.workout[today];
    const checkedIn = s.gym.includes(today);
    add(
      {
        id: "gym",
        time: st.gymTime,
        icon: "dumbbell",
        tint: "--green",
        title: `Gym · Day ${plan.day}`,
        detail: logged ? "Session logged ✓" : checkedIn ? "Checked in — log your sets before you leave" : `${plan.mode === "full" ? "3" : "2"} sets each`,
        action: { kind: "workout" },
      },
      mins(st.gymTime) - 120,
      mins("22:00"),
      logged,
    );
  } else {
    add(
      {
        id: "recovery",
        time: "18:00",
        icon: "walk",
        tint: "--green",
        title: "Recovery day · 30–40 min walk",
        detail: gd.why,
        action: { kind: "steps" },
      },
      mins("16:00"),
      mins("22:00"),
      steps >= st.stepsTarget,
    );
  }

  add(
    {
      id: "steps",
      time: "21:00",
      icon: "walk",
      tint: "--green",
      title: `${st.stepsTarget.toLocaleString("en-IN")} steps`,
      detail: steps ? `${steps.toLocaleString("en-IN")} so far` : "From the Health app",
      action: { kind: "steps" },
      progress: Math.min(1, steps / st.stepsTarget),
    },
    mins("08:00"),
    mins("23:30"),
    steps >= st.stepsTarget,
  );

  const cs = cleanStreak(s, today);
  add(
    {
      id: "log",
      time: "22:30",
      icon: "note",
      tint: "--pink",
      title: "Close the day",
      detail:
        typeof daily.clean === "boolean" || daily.cheat
          ? daily.cheat
            ? "Cheat meal day"
            : daily.clean
              ? `Clean day ✓ · ${cs} in a row`
              : "Marked not clean"
          : "Mark the day clean or not",
      action: { kind: "clean" },
    },
    mins("21:30"),
    mins("23:59"),
    typeof daily.clean === "boolean" || !!daily.cheat,
  );

  add(
    {
      id: "bed",
      time: "23:00",
      icon: "bed",
      tint: "--indigo",
      title: "Lights out by 11",
      detail: "Phone away at 10:45",
    },
    mins("22:30"),
    mins("23:59"),
    false,
  );

  // Tasks from an imported plan (Dashboard → Import a plan).
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  for (const t of s.tasks ?? []) {
    if (t.days?.length && !t.days.includes(dow)) continue;
    if (t.gymDaysOnly && !gd.gym) continue;
    if ((t.from && today < t.from) || (t.until && today > t.until)) continue;
    const time = t.time && /^\d{2}:\d{2}$/.test(t.time) ? t.time : "09:00";
    add(
      { id: `task-${t.id}`, time, icon: "check", tint: "--teal", title: t.title, detail: t.detail ?? "From your plan · tap to tick off", action: { kind: "task", id: t.id } },
      mins(time) - 30,
      Math.min(mins("23:59"), mins(time) + 180),
      !!daily.tasks?.includes(t.id),
    );
  }

  // Someone with no history yet hasn't "missed" anything — don't open their first day with warnings.
  const hasHistory = gymDates(s).length > 0 || Object.keys(s.weigh).length > 0 || Object.keys(s.food).some((d) => d < today);
  return raw
    .map(({ item, at, due, done }) => {
      const status: Status = done ? "done" : now > due ? (hasHistory ? "missed" : "upcoming") : now >= at ? "now" : "upcoming";
      return { ...item, status, due };
    })
    .sort((a, b) => mins(a.time) - mins(b.time));
}

export interface Insight {
  icon: IconName;
  tint: string;
  text: string;
}

/** Short, specific notes about today based on your data. */
export function insights(s: AppState, today: string, now: number): Insight[] {
  const out: Insight[] = [];
  const st = s.settings;
  const since = daysSinceGym(s, today);
  const gd = gymDecision(s, today);
  const { protein, kcal } = proteinOn(s, today);

  if (since !== null && since >= 4) {
    out.push({ icon: "warn", tint: "--red", text: `${since} days since the gym. Go today, even if it's a short restart session.` });
  }

  // Protein pace through the day (7 AM → 9:30 PM).
  const pace = Math.max(0, Math.min(1, (now - 420) / (1290 - 420)));
  const expected = Math.round(st.proteinTarget * pace);
  if (now > 600 && protein < expected - 15) {
    const fix = foodsToClose(expected - protein);
    out.push({
      icon: "fork",
      tint: "--orange",
      text: `${expected - protein} g protein behind pace. ${fix.map((f) => f.name).join(" + ")} gets you back (${fix.reduce((a, f) => a + f.protein, 0)} g).`,
    });
  }
  if (kcal > st.kcalTarget) {
    out.push({ icon: "flame", tint: "--red", text: `${kcal} kcal today — ${kcal - st.kcalTarget} over your ${st.kcalTarget} target.` });
  }

  if (gd.gym && !s.workout[today]) {
    const plan = sessionPlan(s, today);
    const ups = dayOf(plan.day).exercises
      .filter((ex) => ex.kind === "weight")
      .map((ex) => ({ ex, sug: suggest(s, ex, plan, today) }))
      .filter(({ sug }) => sug.last && sug.kg > Math.max(...sug.last.map((x) => x.kg)));
    if (ups.length) {
      out.push({
        icon: "bolt",
        tint: "--green",
        text: `Weight goes up today: ${ups.map(({ ex, sug }) => `${ex.name.split(" (")[0]} → ${sug.kg} kg`).join(", ")}.`,
      });
    }
    if (plan.gapRestart) out.push({ icon: "heart", tint: "--blue", text: "Coming back after a break: weights are set to 80% so your joints catch up." });
  }

  const tr = weightTrend(s, today);
  const w = latestWeight(s);
  if (tr && tr.perWeek < -0.05) {
    const weeks = (w.weight - st.goalWeight) / -tr.perWeek;
    const eta = new Date(Date.now() + weeks * 7 * 86400000).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
    out.push({ icon: "trend", tint: "--teal", text: `Losing ${(-tr.perWeek).toFixed(2)} kg/week lately. At this pace you reach ${st.goalWeight} kg around ${eta}.` });
  } else if (tr && tr.perWeek >= 0.05) {
    out.push({ icon: "trend", tint: "--red", text: `Weight is up ${tr.perWeek.toFixed(2)} kg/week lately. Tighten food first: protein up, snacks out.` });
  } else if (Object.keys(s.weigh).length < 2) {
    out.push({ icon: "scale", tint: "--teal", text: "Log a weigh-in every Monday — after 2 weeks you'll see your real pace and goal date here." });
  }

  const sleep = avgDaily(s, today, 7, (d) => s.daily[d]?.sleepHours);
  if (sleep !== null && sleep < 7) {
    out.push({ icon: "moon", tint: "--indigo", text: `Averaging ${sleep.toFixed(1)} h sleep this week. Under 7 h makes hunger and recovery worse.` });
  }

  const cs = cleanStreak(s, today);
  if (!s.daily[today]?.cheat) {
    out.push(
      cs >= 6
        ? { icon: "check", tint: "--green", text: `${cs} clean days in a row — cheat meal unlocked. One meal, not one day.` }
        : { icon: "lock", tint: "--gray", text: `${cs}/6 clean days. ${6 - cs} more unlock the cheat meal.` },
    );
  }

  // Yesterday's protein.
  const y = proteinOn(s, addDays(today, -1)).protein;
  if (y > 0 && y < st.proteinTarget * 0.8) {
    out.push({ icon: "fork", tint: "--orange", text: `Yesterday was ${y} g protein. Start today with eggs or whey to stay ahead.` });
  }
  return out;
}

export { hhmm };

/** The one thing to do now: the open task with the nearest deadline, else the next upcoming one. */
export function upNext(items: PlanItem[]): PlanItem | undefined {
  const open = items.filter((i) => i.status === "now" && i.action).sort((a, b) => a.due - b.due);
  return open[0] ?? items.find((i) => i.status === "now") ?? items.find((i) => i.status === "upcoming");
}
