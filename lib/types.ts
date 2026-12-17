/** Workout day id: "A", "B", "C" by default; an imported program can have more (up to "G"). */
export type DayKey = string;
export type PainKey = "knee" | "hip" | "back" | "grip";
export type Mode = "restart" | "full" | "deload";

export interface SetLog {
  kg: number;
  reps: number;
  done?: boolean; // ticked off in the workout sheet
}

export interface WorkoutLog {
  day: DayKey;
  mode: Mode;
  /** exercise id -> sets. For cardio, a single entry with reps = minutes. */
  sets: Record<string, SetLog[]>;
  pain: Partial<Record<PainKey, boolean>>;
  note?: string;
}

export interface FoodEntry {
  id: string;
  name: string;
  protein: number;
  kcal: number;
  t?: string; // "HH:MM" when logged
}

export interface WeighIn {
  weight: number;
  waist?: number;
}

export interface DailyLog {
  water?: number; // litres
  steps?: number;
  sleepHours?: number; // last night
  bedTime?: string; // "HH:MM" last night, from Health
  bedBy11?: boolean;
  clean?: boolean; // ate clean all day
  cheat?: boolean; // used the cheat meal today
  tasks?: string[]; // custom task ids ticked off today
}

export interface Settings {
  programStart: string; // YYYY-MM-DD, week 1 of the 8-week block
  startWeight: number;
  goalWeight: number;
  goalDate: string;
  proteinTarget: number;
  kcalTarget: number;
  gymPerWeek: number;
  gymTime: string; // "HH:MM"
  waterTarget: number;
  stepsTarget: number;
  modeOverride: "auto" | Mode;
  /** Saved gym spot for location check-in. 0,0 = not set. */
  gymLat: number;
  gymLng: number;
  gymRadius: number; // metres
  autoCheckin: boolean;
  reminders: boolean;
  essentialsOnly: boolean; // only the must-know reminders instead of ~10 a day
  name: string; // used in some messages
  aiNotify: boolean; // Gemini rewrites each notification with today's numbers
  aiSpice: number; // 1 = firm, 2 = brutal, 3 = savage
  /** Focus (no-fap streak): reminders only after focusFrom and only while at home. */
  focusOn: boolean;
  focusNotify: boolean;
  focusFrom: string; // "HH:MM"
  homeLat: number; // 0,0 = not set
  homeLng: number;
  homeRadius: number; // metres
  /** Pop-ups when you open chosen apps while at home (iPhone Shortcuts "App is opened"). */
  focusNudges: boolean;
  focusNudgeGap: number; // minutes between pop-ups
  focusNudgeAfterOnly: boolean; // only after focusFrom (otherwise the whole time you're home)
  /** Gym pushes written only by Gemini from all your data, in two windows, plus midday check-ins. */
  aiPushOn: boolean;
  aiPushPerWindow: number; // 1–4 per window
  aiAmFrom: string; // "04:00"
  aiAmTo: string; // "08:00"
  aiPmFrom: string; // "18:00"
  aiPmTo: string; // "20:00"
  aiMidday: boolean; // 2 AI check-ins in the middle of the day
  aiPersonal: string; // what drives / hurts you, in your words (Gemini uses it)
  /** Narkanda mode: 10 AI pushes a day about the 17 Dec 2027 climb (replaces the AI gym pushes). */
  narkandaOn: boolean;
}

/** A to-do that comes from an imported plan (or anything else you add). */
export interface CustomTask {
  id: string;
  title: string;
  detail?: string;
  time?: string; // "HH:MM"; default 09:00
  days?: number[]; // 0 = Sunday … 6 = Saturday; empty/missing = every day
  gymDaysOnly?: boolean; // only on days you train
  from?: string; // YYYY-MM-DD
  until?: string; // YYYY-MM-DD
}

/** A workout program that replaces the built-in Day A/B/C (from Dashboard → Import a plan). */
export interface ProgramDoc {
  days: Record<string, { title: string; exercises: import("./program").Exercise[] }>;
  order: string[];
  source?: string; // e.g. "ChatGPT plan, 30 Nov"
  updatedAt?: string;
}

export interface AppState {
  gym: string[];
  food: Record<string, FoodEntry[]>;
  workout: Record<string, WorkoutLog>;
  weigh: Record<string, WeighIn>;
  daily: Record<string, DailyLog>;
  settings: Settings;
  program?: ProgramDoc | null;
  tasks?: CustomTask[];
  focus?: FocusData;
  home?: HomeView;
}

/** The focus streak. Kept separately from the day logs. */
export interface FocusData {
  start: string; // ISO time the current streak began
  best: number; // best streak, days
  urges: number; // urges beaten, all time
  urgesOn?: Record<string, number>; // date -> urges beaten that day (last 60 days)
  slips: string[]; // dates of resets, newest first (last 50)
  reasons?: string; // why you're doing this, in your words
}

export interface HomeView {
  atHome: boolean;
  since?: number;
  via?: "shortcut" | "app";
}

export const DEFAULT_SETTINGS: Settings = {
  programStart: "2026-12-01",
  startWeight: 139.7,
  goalWeight: 107,
  goalDate: "2027-12-31",
  proteinTarget: 160,
  kcalTarget: 2200,
  gymPerWeek: 3,
  gymTime: "18:00",
  waterTarget: 4,
  stepsTarget: 8000,
  modeOverride: "auto",
  // Cult Rajouri Garden — Plus Code 7JWVJ4W8+CR (J4W8+CR Delhi)
  gymLat: 28.646062,
  gymLng: 77.117063,
  gymRadius: 150,
  autoCheckin: true,
  reminders: false,
  essentialsOnly: false,
  name: "Anmol",
  aiNotify: true,
  aiSpice: 2,
  focusOn: true,
  focusNotify: true,
  focusFrom: "20:00",
  homeLat: 0,
  homeLng: 0,
  homeRadius: 120,
  focusNudges: true,
  focusNudgeGap: 5,
  focusNudgeAfterOnly: false,
  aiPushOn: true,
  aiPushPerWindow: 3,
  aiAmFrom: "04:00",
  aiAmTo: "08:00",
  aiPmFrom: "18:00",
  aiPmTo: "20:00",
  aiMidday: true,
  aiPersonal: "",
  narkandaOn: true,
};

export interface PlanUpdate {
  id: string;
  date: string; // YYYY-MM-DD
  kind: "update" | "goal" | "rule";
  title: string;
  body: string;
  at?: string; // ISO time it was posted
  applied?: Record<string, { from: unknown; to: unknown }>; // targets this update changed
}

export interface PhotoMeta {
  id: string;
  date: string;
  weight?: number;
  w: number;
  h: number;
  bytes: number;
  type: string;
}

export interface Presence {
  arrivedAt?: number; // ms
  lastSeen?: number; // ms
  loggedFor?: string; // date the stay was logged
}

export const DWELL_MIN = 15;
