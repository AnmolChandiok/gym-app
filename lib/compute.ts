import { addDays, daysBetween, weekStart } from "./dates";
import { DAY_ORDER, PROGRAM, type Exercise } from "./program";
import type { AppState, DayKey, Mode, SetLog, WorkoutLog } from "./types";

/** All gym dates: explicit check-ins plus any day with a logged workout. */
export function gymDates(s: AppState): string[] {
  return [...new Set([...s.gym, ...Object.keys(s.workout)])].sort();
}

export function lastGymBefore(s: AppState, today: string, inclusive = true): string | null {
  const ds = gymDates(s).filter((d) => (inclusive ? d <= today : d < today));
  return ds.length ? ds[ds.length - 1] : null;
}

export function daysSinceGym(s: AppState, today: string): number | null {
  const last = lastGymBefore(s, today);
  return last ? daysBetween(last, today) : null;
}

export function gymDaysInMonth(s: AppState, today: string): number {
  const prefix = today.slice(0, 7);
  return gymDates(s).filter((d) => d.startsWith(prefix)).length;
}

export function gymDaysThisWeek(s: AppState, today: string): number {
  const ws = weekStart(today);
  return gymDates(s).filter((d) => d >= ws && d <= today).length;
}

/** Consecutive weeks (Mon–Sun) with 3+ gym days. This week counts once it hits 3. */
export function weekStreak(s: AppState, today: string, perWeek = 3): number {
  const dates = gymDates(s);
  const count = (ws: string) => dates.filter((d) => d >= ws && d < addDays(ws, 7)).length;
  let ws = weekStart(today);
  let streak = count(ws) >= perWeek ? 1 : 0;
  ws = addDays(ws, -7);
  while (count(ws) >= perWeek) {
    streak++;
    ws = addDays(ws, -7);
  }
  return streak;
}

function sortedWorkouts(s: AppState, before?: string): [string, WorkoutLog][] {
  return Object.entries(s.workout)
    .filter(([d]) => !before || d < before)
    .sort(([a], [b]) => (a < b ? -1 : 1));
}

export function nextDay(s: AppState, today: string): DayKey {
  // If today already has a workout, "today's session" is that one.
  if (s.workout[today]) return s.workout[today].day;
  const ws = sortedWorkouts(s, today);
  if (!ws.length) return "A";
  const last = ws[ws.length - 1][1].day;
  return DAY_ORDER[(DAY_ORDER.indexOf(last) + 1) % DAY_ORDER.length];
}

export function blockWeek(s: AppState, today: string): number {
  const d = daysBetween(s.settings.programStart, today);
  if (d < 0) return 1;
  return (Math.floor(d / 7) % 8) + 1;
}

export interface SessionPlan {
  day: DayKey;
  mode: Mode;
  week: number;
  sets: number;
  reason: string;
  gapRestart: boolean;
}

export function sessionPlan(s: AppState, today: string, dayOverride?: DayKey): SessionPlan {
  const day = dayOverride ?? nextDay(s, today);
  const week = blockWeek(s, today);
  const last = lastGymBefore(s, today, false);
  const gap = last ? daysBetween(last, today) : Infinity;
  const gapRestart = gap >= 7 && gymDates(s).length > 0;

  let mode: Mode;
  let reason: string;
  if (s.settings.modeOverride !== "auto") {
    mode = s.settings.modeOverride;
    reason = "Set manually in Settings";
  } else if (gapRestart) {
    mode = "restart";
    reason = `${gap} days since your last session — ease back in`;
  } else if (week <= 2) {
    mode = "restart";
    reason = `Week ${week} of 8 — restart weeks`;
  } else if (week === 8) {
    mode = "deload";
    reason = "Week 8 of 8 — deload, lighter on purpose";
  } else {
    mode = "full";
    reason = `Week ${week} of 8 — build weeks`;
  }
  return { day, mode, week, sets: mode === "full" ? 3 : 2, reason, gapRestart };
}

const round = (kg: number, step: number) => {
  const inc = step >= 2.5 ? 2.5 : step || 1;
  return Math.max(0, Math.round(kg / inc) * inc);
};

export interface Suggestion {
  kg: number;
  note: string;
  last?: SetLog[];
}

/** Progression rule for one exercise, based on its last two logged sessions. */
export function suggest(s: AppState, ex: Exercise, plan: SessionPlan, today: string): Suggestion {
  if (ex.kind === "cardio") {
    const mins = plan.mode === "full" ? ex.reps[1] : ex.reps[0];
    return { kg: 0, note: `${mins} min, easy pace` };
  }
  const history = sortedWorkouts(s, today).filter(([, w]) => w.sets[ex.id]?.length);
  if (!history.length) return { kg: ex.start, note: "First time — starting weight, adjust if too easy" };

  const [, lastW] = history[history.length - 1];
  const lastSets = lastW.sets[ex.id];
  const lastKg = Math.max(...lastSets.map((x) => x.kg));
  const hurt = (w: WorkoutLog) => ex.watch.some((p) => w.pain[p]);

  let kg = lastKg;
  let note: string;
  if (hurt(lastW)) {
    const prev = history.length > 1 ? history[history.length - 2][1] : null;
    if (prev && hurt(prev)) {
      kg = round(lastKg * 0.9, ex.step);
      note = "Pain two sessions running — dropped 10%";
    } else {
      note = "Pain flagged last time — same weight";
    }
  } else if (lastW.mode === "full" && lastSets.every((x) => x.reps >= ex.reps[1])) {
    kg = lastKg + ex.step;
    note = `Hit ${ex.reps[1]} on every set — +${ex.step} kg`;
  } else {
    note = `Same weight — aim for ${ex.reps[1]} reps on every set`;
  }

  if (plan.gapRestart) {
    kg = round(kg * 0.8, ex.step);
    note = "Back after a break — 80% of last time";
  } else if (plan.mode === "deload") {
    kg = round(kg * 0.9, ex.step);
    note = "Deload — 90%";
  } else if (plan.mode === "restart") {
    note = "Restart week — leave 3–4 reps in the tank";
  }
  return { kg, note, last: lastSets };
}

export function proteinOn(s: AppState, date: string) {
  const items = s.food[date] ?? [];
  return {
    protein: items.reduce((a, f) => a + f.protein, 0),
    kcal: items.reduce((a, f) => a + f.kcal, 0),
  };
}

/**
 * Was this day clean? Your own tick (or untick) always wins. Otherwise it is worked out
 * automatically: food was logged, calories stayed within target, and no cheat meal.
 */
export function cleanState(s: AppState, date: string): { clean: boolean; auto: boolean } {
  const d = s.daily[date];
  if (d?.cheat) return { clean: false, auto: false };
  if (typeof d?.clean === "boolean") return { clean: d.clean, auto: false };
  const items = s.food[date] ?? [];
  const { kcal } = proteinOn(s, date);
  return { clean: items.length >= 2 && kcal <= s.settings.kcalTarget, auto: true };
}

/** Consecutive clean days ending today (or yesterday if today isn't clean yet), since the last cheat. */
export function cleanStreak(s: AppState, today: string): number {
  let d = cleanState(s, today).clean ? today : addDays(today, -1);
  let n = 0;
  while (cleanState(s, d).clean) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Average of a daily number over the last n days that have a value. */
export function avgDaily(s: AppState, today: string, n: number, pick: (date: string) => number | undefined) {
  const vals: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = pick(addDays(today, -i));
    if (typeof v === "number" && v > 0) vals.push(v);
  }
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/** Linear trend of weigh-ins over the last `days` days: kg per week (negative = losing). */
export function weightTrend(s: AppState, today: string, days = 56): { perWeek: number; points: number } | null {
  const pts = Object.entries(s.weigh)
    .filter(([d]) => daysBetween(d, today) <= days && d <= today)
    .map(([d, w]) => [daysBetween(today, d), w.weight] as const);
  if (pts.length < 2) return null;
  const n = pts.length;
  const mx = pts.reduce((a, [x]) => a + x, 0) / n;
  const my = pts.reduce((a, [, y]) => a + y, 0) / n;
  const num = pts.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0);
  const den = pts.reduce((a, [x]) => a + (x - mx) ** 2, 0);
  if (!den) return null;
  return { perWeek: (num / den) * 7, points: n };
}

export function latestWeight(s: AppState): { date: string | null; weight: number; waist?: number } {
  const ds = Object.keys(s.weigh).sort();
  if (!ds.length) return { date: null, weight: s.settings.startWeight };
  const d = ds[ds.length - 1];
  return { date: d, ...s.weigh[d] };
}

export function dayTitle(day: DayKey) {
  return `Day ${day} · ${PROGRAM[day].title}`;
}
