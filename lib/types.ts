export type DayKey = "A" | "B" | "C";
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
}

export interface AppState {
  gym: string[];
  food: Record<string, FoodEntry[]>;
  workout: Record<string, WorkoutLog>;
  weigh: Record<string, WeighIn>;
  daily: Record<string, DailyLog>;
  settings: Settings;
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
