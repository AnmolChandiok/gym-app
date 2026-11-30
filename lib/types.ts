export type DayKey = "A" | "B" | "C";
export type PainKey = "knee" | "hip" | "back" | "grip";
export type Mode = "restart" | "full" | "deload";

export interface SetLog {
  kg: number;
  reps: number;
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
}

export interface WeighIn {
  weight: number;
  waist?: number;
}

export interface DailyLog {
  water?: number; // litres
  steps?: number;
  sleepHours?: number;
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
  waterTarget: number;
  stepsTarget: number;
  modeOverride: "auto" | Mode;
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
  waterTarget: 4,
  stepsTarget: 8000,
  modeOverride: "auto",
};
