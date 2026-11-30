import type { DayKey, PainKey, ProgramDoc } from "./types";

export interface Exercise {
  id: string;
  name: string;
  kind: "weight" | "cardio";
  /** rep range for weights, [minutes, minutes] for cardio */
  reps: [number, number];
  /** kg added when you earn a progression */
  step: number;
  /** first-ever suggested weight (kg) */
  start: number;
  /** pain flags that pause progression for this exercise */
  watch: PainKey[];
  cue?: string;
}

/**
 * Three full-body-ish days, all machine/cable friendly so the knees, left hip and
 * lower back stay out of trouble. Edit freely — ids are what logs are keyed by,
 * so keep an id the same if you only rename an exercise.
 */
export const DEFAULT_PROGRAM: Record<DayKey, { title: string; exercises: Exercise[] }> = {
  A: {
    title: "Push + Legs",
    exercises: [
      { id: "leg_press", name: "Leg press (stop above 90°)", kind: "weight", reps: [10, 12], step: 5, start: 60, watch: ["knee", "hip", "back"], cue: "Feet high on the plate, don't let the hips curl up" },
      { id: "chest_press", name: "Machine chest press", kind: "weight", reps: [8, 12], step: 2.5, start: 30, watch: [] },
      { id: "shoulder_press", name: "Machine shoulder press", kind: "weight", reps: [8, 12], step: 2.5, start: 20, watch: ["back"] },
      { id: "leg_ext", name: "Leg extension (light)", kind: "weight", reps: [12, 15], step: 2.5, start: 20, watch: ["knee"] },
      { id: "pushdown", name: "Cable triceps pushdown", kind: "weight", reps: [10, 15], step: 2.5, start: 15, watch: [] },
      { id: "incline_walk", name: "Incline treadmill walk", kind: "cardio", reps: [15, 25], step: 0, start: 0, watch: ["knee", "hip"] },
    ],
  },
  B: {
    title: "Pull + Core",
    exercises: [
      { id: "lat_pulldown", name: "Lat pulldown", kind: "weight", reps: [8, 12], step: 2.5, start: 35, watch: ["grip"] },
      { id: "cable_row", name: "Seated cable row", kind: "weight", reps: [8, 12], step: 2.5, start: 35, watch: ["back", "grip"] },
      { id: "ham_curl", name: "Seated hamstring curl", kind: "weight", reps: [10, 12], step: 2.5, start: 25, watch: ["knee"] },
      { id: "face_pull", name: "Cable face pull", kind: "weight", reps: [12, 15], step: 2.5, start: 10, watch: [] },
      { id: "curl", name: "Dumbbell curl", kind: "weight", reps: [10, 12], step: 1, start: 7.5, watch: ["grip"] },
      { id: "cycle", name: "Stationary cycle", kind: "cardio", reps: [15, 25], step: 0, start: 0, watch: ["knee"] },
    ],
  },
  C: {
    title: "Full body",
    exercises: [
      { id: "box_squat", name: "Goblet box squat (to bench)", kind: "weight", reps: [8, 10], step: 2, start: 10, watch: ["knee", "hip", "back"], cue: "Sit back to the bench, stand up tall" },
      { id: "chest_row", name: "Chest-supported row", kind: "weight", reps: [8, 12], step: 2.5, start: 30, watch: ["grip"] },
      { id: "incline_db", name: "Incline dumbbell press", kind: "weight", reps: [8, 12], step: 2, start: 12, watch: [] },
      { id: "glute_bridge", name: "Glute bridge / hip thrust machine", kind: "weight", reps: [10, 12], step: 5, start: 30, watch: ["hip", "back"] },
      { id: "farmer", name: "Farmer carry (seconds as reps)", kind: "weight", reps: [30, 45], step: 2, start: 16, watch: ["grip", "back"] },
      { id: "cross_trainer", name: "Cross trainer", kind: "cardio", reps: [15, 25], step: 0, start: 0, watch: ["knee", "hip"] },
    ],
  },
};

export const DEFAULT_ORDER: DayKey[] = ["A", "B", "C"];

/**
 * The program in use. Starts as the built-in one; an imported program (Dashboard → Import a plan)
 * replaces it in place, so every screen that reads PROGRAM / DAY_ORDER follows along.
 */
export const PROGRAM: Record<DayKey, { title: string; exercises: Exercise[] }> = { ...DEFAULT_PROGRAM };
export const DAY_ORDER: DayKey[] = [...DEFAULT_ORDER];
let applied: ProgramDoc | null | undefined;

export function applyProgram(doc: ProgramDoc | null | undefined) {
  if (doc === applied) return;
  applied = doc;
  const days = doc && doc.order.length ? doc.days : DEFAULT_PROGRAM;
  const order = doc && doc.order.length ? doc.order : DEFAULT_ORDER;
  for (const k of Object.keys(PROGRAM)) delete PROGRAM[k];
  Object.assign(PROGRAM, days);
  DAY_ORDER.splice(0, DAY_ORDER.length, ...order.filter((k) => days[k]));
}

/** A day of the program; old logs may name a day the current program no longer has. */
export function dayOf(k: DayKey): { title: string; exercises: Exercise[] } {
  return PROGRAM[k] ?? DEFAULT_PROGRAM[k] ?? { title: `Day ${k}`, exercises: [] };
}

export const PAIN_LABELS: Record<PainKey, string> = {
  knee: "Knee",
  hip: "Left hip",
  back: "Back",
  grip: "Grip",
};

/** The 8-week block, shown in the app so the rules are always in front of you. */
export const BLOCK_RULES = [
  "Weeks 1–2 · Restart: 2 sets per exercise, stop with 3–4 reps left in the tank.",
  "Weeks 3–7 · Full: 3 sets. Hit the top of the rep range on every set → add weight next time.",
  "Week 8 · Deload: 2 sets at ~90% weight. Then a new block starts at week 1.",
  "Any pain flag on an exercise → keep the same weight. Two sessions in a row → drop 10%.",
  "7+ days away from the gym → that session is a restart at ~80% of your last weights.",
];
