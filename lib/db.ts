import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_SETTINGS, type AppState, type Settings } from "./types";

/**
 * Everything is stored in one file on this computer: .data/db.json in the app folder.
 * Back that file up now and then — it is all your data.
 */
const FILE = path.join(process.cwd(), ".data", "db.json");

interface Db {
  gym: string[];
  food: AppState["food"];
  workout: AppState["workout"];
  weigh: AppState["weigh"];
  daily: AppState["daily"];
  settings: Partial<Settings>;
}

export const HASHES = ["food", "workout", "weigh", "daily"] as const;
export type HashName = (typeof HASHES)[number];

let db: Db | null = null;

function read(): Db {
  if (db) return db;
  const empty: Db = { gym: [], food: {}, workout: {}, weigh: {}, daily: {}, settings: {} };
  try {
    db = { ...empty, ...JSON.parse(fs.readFileSync(FILE, "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
      // Keep a copy of an unreadable file rather than overwriting it.
      try {
        fs.copyFileSync(FILE, `${FILE}.broken-${Date.now()}`);
      } catch {}
      console.error("Could not read", FILE, e);
    }
    db = empty;
  }
  return db!;
}

function write() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(db, null, 1));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

export async function hset(name: HashName, field: string, value: unknown) {
  (read()[name] as Record<string, unknown>)[field] = value;
  write();
}

export async function hdel(name: HashName, field: string) {
  delete (read()[name] as Record<string, unknown>)[field];
  write();
}

export async function setGym(date: string, on: boolean) {
  const d = read();
  const s = new Set(d.gym);
  if (on) s.add(date);
  else s.delete(date);
  d.gym = [...s].sort();
  write();
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...read().settings };
}

export async function saveSettings(s: Partial<Settings>) {
  const d = read();
  d.settings = { ...d.settings, ...s };
  write();
  return getSettings();
}

export async function loadState(): Promise<AppState> {
  const d = read();
  return {
    gym: [...d.gym],
    food: d.food,
    workout: d.workout,
    weigh: d.weigh,
    daily: d.daily,
    settings: await getSettings(),
  };
}

export async function hget<T>(name: HashName, field: string): Promise<T | null> {
  return ((read()[name] as Record<string, unknown>)[field] as T) ?? null;
}
