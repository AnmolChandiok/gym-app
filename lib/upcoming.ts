import { blockWeek, cleanStreak, latestWeight, sessionPlan, weightTrend } from "./compute";
import { addDays, daysBetween, isMonday } from "./dates";
import { gymDecision, type IconName } from "./plan";
import { PROGRAM } from "./program";
import type { AppState } from "./types";

export interface UpcomingItem {
  date: string;
  icon: IconName;
  tint: string;
  title: string;
  detail: string;
}

/** The next 7 days if you follow the plan: gym days, weigh-ins, block changes, cheat meal. */
export function upcoming(s: AppState, today: string): UpcomingItem[] {
  const out: UpcomingItem[] = [];
  // Simulate the week forward, assuming each planned gym day happens.
  let sim: AppState = s;
  if (gymDecision(s, today).gym && !s.gym.includes(today)) sim = { ...s, gym: [...s.gym, today].sort() };
  let lastDay = sessionPlan(sim, today).day;
  const cs = cleanStreak(s, today);
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i);
    if (isMonday(d)) out.push({ date: d, icon: "scale", tint: "--teal", title: "Monday weigh-in", detail: "Weight and waist, before food" });
    const wk = blockWeek(s, d);
    if (wk !== blockWeek(s, addDays(d, -1))) {
      const label = wk === 8 ? "Deload week starts — lighter on purpose" : wk === 1 ? "New 8-week block starts" : wk === 3 ? "Build weeks start — 3 sets" : "";
      if (label) out.push({ date: d, icon: "bolt", tint: "--orange", title: label, detail: `Week ${wk} of 8` });
    }
    if (gymDecision(sim, d).gym) {
      const order = ["A", "B", "C"] as const;
      const next = order[(order.indexOf(lastDay) + 1) % 3];
      out.push({ date: d, icon: "dumbbell", tint: "--green", title: `Gym · Day ${next}`, detail: PROGRAM[next].title });
      lastDay = next;
      sim = { ...sim, gym: [...sim.gym, d].sort() };
    }
    if (cs < 6 && i === 6 - cs) out.push({ date: d, icon: "flame", tint: "--orange", title: "Cheat meal unlocks", detail: "If every day until then is clean" });
  }
  return out.slice(0, 8);
}

export interface GoalView {
  start: number;
  now: number;
  goal: number;
  goalDate: string;
  needPerWeek: number; // kg/week needed to hit the goal date
  pacePerWeek: number | null; // actual, negative = losing
  projectedDate: string | null; // at current pace
  onTrack: boolean | null;
  nextMilestone: number;
  milestoneDate: string | null;
  revised: string; // one-line revised goal
}

const fmtMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

/** Goal, real pace, projected date and a revised goal based on your own weigh-ins. */
export function goalView(s: AppState, today: string): GoalView {
  const st = s.settings;
  const w = latestWeight(s).weight;
  const weeksLeft = Math.max(1, daysBetween(today, st.goalDate) / 7);
  const needPerWeek = Math.max(0, (w - st.goalWeight) / weeksLeft);
  const tr = weightTrend(s, today);
  const pace = tr ? tr.perWeek : null;
  let projectedDate: string | null = null;
  if (pace !== null && pace < -0.02) projectedDate = addDays(today, Math.round(((w - st.goalWeight) / -pace) * 7));
  const nextMilestone = Math.floor((w - 0.01) / 5) * 5;
  const milestoneDate = pace !== null && pace < -0.02 ? addDays(today, Math.round(((w - nextMilestone) / -pace) * 7)) : null;
  const onTrack = projectedDate ? projectedDate <= st.goalDate : pace === null ? null : false;
  let revised: string;
  if (w <= st.goalWeight) revised = "Goal reached — set a new one in Settings.";
  else if (pace === null) revised = `Log 2+ weigh-ins to see your real pace. To reach ${st.goalWeight} kg by ${fmtMonth(st.goalDate)} you need about −${needPerWeek.toFixed(2)} kg a week.`;
  else if (onTrack) revised = `On track: at −${(-pace).toFixed(2)} kg/week you reach ${st.goalWeight} kg around ${fmtMonth(projectedDate!)}, before ${fmtMonth(st.goalDate)}.`;
  else if (projectedDate)
    revised = `At your current pace you reach ${st.goalWeight} kg around ${fmtMonth(projectedDate)}. To keep ${fmtMonth(st.goalDate)}, lose −${needPerWeek.toFixed(2)} kg a week (now −${(-pace).toFixed(2)}).`;
  else revised = `Weight isn't going down lately. To reach ${st.goalWeight} kg by ${fmtMonth(st.goalDate)} you need −${needPerWeek.toFixed(2)} kg a week.`;
  return { start: st.startWeight, now: w, goal: st.goalWeight, goalDate: st.goalDate, needPerWeek, pacePerWeek: pace, projectedDate, onTrack, nextMilestone, milestoneDate, revised };
}

export { fmtMonth };
