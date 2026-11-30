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
  push?: PushSub[];
  pushLog?: Record<string, string[]>; // date -> reminder ids already sent
}

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  added: string;
}

export const HASHES = ["food", "workout", "weigh", "daily"] as const;
export type HashName = (typeof HASHES)[number];

// File mode only: one in-process copy of the file (Node runs one request's sync code at a time).
let fileDb: Db | null = null;
const empty = (): Db => ({ gym: [], food: {}, workout: {}, weigh: {}, daily: {}, settings: {} });

/**
 * Load the data set. With Redis every call gets its own fresh copy, so concurrent
 * requests never share (and overwrite) one object; pass that copy back to write().
 */
async function load(): Promise<Db> {
  if (redis) return { ...empty(), ...((await redis.get<Db>(KEY)) ?? {}) };
  return read();
}

async function write(d: Db) {
  if (redis) {
    await redis.set(KEY, d);
    return;
  }
  if (storageMissing) throw new Error("No database connected on Vercel");
  writeFile(d);
}

function read(): Db {
  if (fileDb) return fileDb;
  try {
    fileDb = { ...empty(), ...JSON.parse(fs.readFileSync(FILE, "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
      // Keep a copy of an unreadable file rather than overwriting it.
      try {
        fs.copyFileSync(FILE, `${FILE}.broken-${Date.now()}`);
      } catch {}
      console.error("Could not read", FILE, e);
    }
    fileDb = empty();
  }
  return fileDb!;
}

function writeFile(d: Db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(d, null, 1));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

export async function hset(name: HashName, field: string, value: unknown) {
  const d = await load();
  (d[name] as Record<string, unknown>)[field] = value;
  await write(d);
}

export async function hdel(name: HashName, field: string) {
  const d = await load();
  delete (d[name] as Record<string, unknown>)[field];
  await write(d);
}

export async function setGym(date: string, on: boolean) {
  const d = await load();
  const s = new Set(d.gym);
  if (on) s.add(date);
  else s.delete(date);
  d.gym = [...s].sort();
  await write(d);
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await load()).settings };
}

export async function saveSettings(s: Partial<Settings>) {
  const d = await load();
  d.settings = { ...d.settings, ...s };
  await write(d);
  return { ...DEFAULT_SETTINGS, ...d.settings };
}

export async function loadState(): Promise<AppState> {
  const d = await load();
  return {
    gym: [...d.gym],
    food: d.food,
    workout: d.workout,
    weigh: d.weigh,
    daily: d.daily,
    settings: { ...DEFAULT_SETTINGS, ...d.settings },
  };
}

export async function hget<T>(name: HashName, field: string): Promise<T | null> {
  return (((await load())[name] as Record<string, unknown>)[field] as T) ?? null;
}

// ---------- Push subscriptions (not sent to the browser) ----------
// On Redis these live in their own keys, so the reminder job never rewrites your data.

const PUSH_KEY = "gym:push"; // hash: endpoint -> subscription
const SENT_PREFIX = "gym:sent:"; // gym:sent:<date>:<id>, expires after 3 days

export async function listPush(): Promise<PushSub[]> {
  if (redis) return Object.values((await redis.hgetall<Record<string, PushSub>>(PUSH_KEY)) ?? {});
  return [...(read().push ?? [])];
}

export async function addPush(sub: PushSub) {
  if (redis) {
    await redis.hset(PUSH_KEY, { [sub.endpoint]: sub });
    return;
  }
  const d = read();
  d.push = [...(d.push ?? []).filter((x) => x.endpoint !== sub.endpoint), sub].slice(-10);
  await write(d);
}

export async function removePush(endpoint: string) {
  if (redis) {
    await redis.hdel(PUSH_KEY, endpoint);
    return;
  }
  const d = read();
  d.push = (d.push ?? []).filter((x) => x.endpoint !== endpoint);
  await write(d);
}

/** Atomically claim one reminder for a date. Only the first caller gets true. */
export async function claimReminder(date: string, id: string): Promise<boolean> {
  if (redis) return (await redis.set(`${SENT_PREFIX}${date}:${id}`, 1, { nx: true, ex: 3 * 86400 })) === "OK";
  const d = read();
  const log = d.pushLog ?? {};
  if ((log[date] ?? []).includes(id)) return false;
  log[date] = [...(log[date] ?? []), id];
  for (const k of Object.keys(log).sort().slice(0, -3)) delete log[k];
  d.pushLog = log;
  await write(d);
  return true;
}

/** Undo a claim when nothing was delivered, so the next run retries it. */
export async function releaseReminder(date: string, id: string) {
  if (redis) {
    await redis.del(`${SENT_PREFIX}${date}:${id}`);
    return;
  }
  const d = read();
  if (d.pushLog?.[date]) d.pushLog[date] = d.pushLog[date].filter((x) => x !== id);
  await write(d);
}
