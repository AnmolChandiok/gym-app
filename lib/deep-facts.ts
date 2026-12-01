import { avgDaily, cleanStreak, daysSinceGym, gymDates, gymDaysInMonth, gymDaysThisWeek, latestWeight, proteinOn, sessionPlan, weekStreak } from "./compute";
import { addDays, daysBetween } from "./dates";
import { gymDecision } from "./plan";
import { dayOf } from "./program";
import { goalView } from "./upcoming";
import type { AppState } from "./types";

const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/**
 * Everything Gemini needs to write a push that only fits Anmol, today: his trends and his
 * patterns, not just today's numbers. Plain numbers and short phrases; no raw logs.
 */
export function deepFacts(s: AppState, today: string) {
  const st = s.settings;
  const gyms = gymDates(s);
  const inLast = (n: number) => gyms.filter((d) => d <= today && daysBetween(d, today) < n).length;
  const g = goalView(s, today);
  const w = latestWeight(s);
  const plan = sessionPlan(s, today);
  const gymDay = gymDecision(s, today).gym;

  // Weekdays he tends to skip: the last 8 weeks of planned-vs-done by weekday.
  const skips: Record<number, number> = {};
  for (let i = 1; i <= 56; i++) {
    const d = addDays(today, -i);
    if (gymDecision(s, d).gym && !gyms.includes(d)) skips[dow(d)] = (skips[dow(d)] ?? 0) + 1;
  }
  const worstDay = Object.entries(skips).sort((a, b) => b[1] - a[1])[0];

  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, -i - 1));
  const proteinHit = last7.filter((d) => proteinOn(s, d).protein >= st.proteinTarget).length;
  const proteinLogged = last7.filter((d) => (s.food[d] ?? []).length).length;
  const avgProtein = Math.round(avgDaily(s, today, 7, (d) => (s.food[d]?.length ? proteinOn(s, d).protein : undefined)) ?? 0);
  const avgSleep = avgDaily(s, today, 7, (d) => s.daily[d]?.sleepHours);
  const avgSteps = avgDaily(s, today, 7, (d) => s.daily[d]?.steps);
  const weeksToGoal = g.pacePerWeek && g.pacePerWeek < -0.02 ? Math.round((w.weight - st.goalWeight) / -g.pacePerWeek) : null;
  const weeksLeft = Math.round(daysBetween(today, st.goalDate) / 7);

  return {
    name: st.name || "Anmol",
    today: `${DOW[dow(today)]} ${today}`,
    isGymDay: gymDay,
    wentToGymToday: gyms.includes(today),
    todaysWorkout: gymDay ? `Day ${plan.day} · ${dayOf(plan.day).title}: ${dayOf(plan.day).exercises.map((e) => e.name.replace(/\s*\(.*?\)/, "")).join(", ")}` : "rest day",
    usualGymTime: st.gymTime,
    daysSinceLastGym: daysSinceGym(s, today),
    gymDaysThisWeek: gymDaysThisWeek(s, today),
    gymTargetPerWeek: st.gymPerWeek,
    gymDaysLast14: inLast(14),
    gymDaysLast30: inLast(30),
    gymDaysThisMonth: gymDaysInMonth(s, today),
    weeksInARowHittingTarget: weekStreak(s, today, st.gymPerWeek),
    usuallySkips: worstDay && worstDay[1] >= 2 ? `${DOW[Number(worstDay[0])]}s (missed ${worstDay[1]} planned sessions in 8 weeks)` : undefined,
    startWeightKg: st.startWeight,
    currentWeightKg: w.weight,
    goalWeightKg: st.goalWeight,
    goalDate: st.goalDate,
    kgLostSoFar: Math.round((st.startWeight - w.weight) * 10) / 10,
    kgToGo: Math.round((w.weight - st.goalWeight) * 10) / 10,
    weeksLeftToGoalDate: weeksLeft,
    actualPaceKgPerWeek: g.pacePerWeek === null ? "not enough weigh-ins" : Math.round(g.pacePerWeek * 100) / 100,
    neededPaceKgPerWeek: Math.round(g.needPerWeek * 100) / 100,
    atThisPaceWeeksToGoal: weeksToGoal ?? (g.pacePerWeek === null ? "unknown" : "never (weight not dropping)"),
    lastWeighIn: w.date ?? "never",
    proteinToday: proteinOn(s, today).protein,
    proteinTarget: st.proteinTarget,
    proteinTargetHitLast7Days: `${proteinHit}/7`,
    daysFoodLoggedLast7: `${proteinLogged}/7`,
    avgProteinLast7: avgProtein || "not logged",
    waterTodayL: s.daily[today]?.water ?? 0,
    waterTargetL: st.waterTarget,
    stepsToday: s.daily[today]?.steps ?? 0,
    avgStepsLast7: avgSteps ? Math.round(avgSteps) : "not logged",
    avgSleepLast7: avgSleep ? Math.round(avgSleep * 10) / 10 : "not logged",
    cleanEatingDaysInARow: cleanStreak(s, today),
    personalFuel: st.aiPersonal?.trim() || undefined,
  };
}
