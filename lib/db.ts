import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { DEFAULT_SETTINGS, type AppState, type Settings } from "./types";

/**
 * Where data lives:
 * - On your PC: one file, .data/db.json in the app folder. Back it up now and then.
 * - On Vercel: Upstash Redis (free). Vercel adds its env vars when you connect it
 *   from the project's Storage tab. The whole data set is one JSON document.
 */
const FILE = path.join(process.cwd(), ".data", "db.json");
const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;
const KEY = "gym:db";

/** True on Vercel when no database is connected yet — saving can't work there. */
export const storageMissing = !redis && !!process.env.VERCEL;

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
const empty = (): Db => ({ gym: [], food: {}, workout: {}, weigh: {}, daily: {}, settings: {} });

/** Load the data set. Redis is re-read on every request so all devices stay in sync. */
async function load(): Promise<Db> {
  if (redis) {
    db = { ...empty(), ...((await redis.get<Db>(KEY)) ?? {}) };
    return db;
  }
  return read();
}

async function write() {
  if (redis) {
    await redis.set(KEY, db);
    return;
  }
  if (storageMissing) throw new Error("No database connected on Vercel");
  writeFile();
}

function read(): Db {
  if (db) return db;
  try {
    db = { ...empty(), ...JSON.parse(fs.readFileSync(FILE, "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
      // Keep a copy of an unreadable file rather than overwriting it.
      try {
        fs.copyFileSync(FILE, `${FILE}.broken-${Date.now()}`);
      } catch {}
      console.error("Could not read", FILE, e);
    }
    db = empty();
  }
  return db!;
}

function writeFile() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(db, null, 1));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

export async function hset(name: HashName, field: string, value: unknown) {
  ((await load())[name] as Record<string, unknown>)[field] = value;
  await write();
}

export async function hdel(name: HashName, field: string) {
  delete ((await load())[name] as Record<string, unknown>)[field];
  await write();
}

export async function setGym(date: string, on: boolean) {
  const d = await load();
  const s = new Set(d.gym);
  if (on) s.add(date);
  else s.delete(date);
  d.gym = [...s].sort();
  await write();
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await load()).settings };
}

export async function saveSettings(s: Partial<Settings>) {
  const d = await load();
  d.settings = { ...d.settings, ...s };
  await write();
  return getSettings();
}

export async function loadState(): Promise<AppState> {
  const d = await load();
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
  return (((await load())[name] as Record<string, unknown>)[field] as T) ?? null;
}
