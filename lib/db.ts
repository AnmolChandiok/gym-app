import "server-only";
import { Redis } from "@upstash/redis";
import { DEFAULT_SETTINGS, type AppState, type Settings } from "./types";

/**
 * Storage: Upstash Redis on Vercel (env vars are added automatically when you
 * connect it from the Storage tab). Without those env vars — e.g. on your own
 * computer — data lives in memory and is lost on restart.
 */
const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

export const usingMemory = !redis;

type Hash = Record<string, unknown>;
const mem = {
  sets: new Map<string, Set<string>>(),
  hashes: new Map<string, Hash>(),
  strings: new Map<string, unknown>(),
};

const P = "gym:"; // key prefix

export const HASHES = ["food", "workout", "weigh", "daily"] as const;
export type HashName = (typeof HASHES)[number];

async function hgetall<T>(name: HashName): Promise<Record<string, T>> {
  if (redis) return ((await redis.hgetall<Record<string, T>>(P + name)) ?? {}) as Record<string, T>;
  return (mem.hashes.get(name) ?? {}) as Record<string, T>;
}

export async function hset(name: HashName, field: string, value: unknown) {
  if (redis) return void (await redis.hset(P + name, { [field]: value }));
  const h = mem.hashes.get(name) ?? {};
  h[field] = value;
  mem.hashes.set(name, h);
}

export async function hdel(name: HashName, field: string) {
  if (redis) return void (await redis.hdel(P + name, field));
  delete mem.hashes.get(name)?.[field];
}

export async function hget<T>(name: HashName, field: string): Promise<T | null> {
  if (redis) return (await redis.hget<T>(P + name, field)) ?? null;
  return (mem.hashes.get(name)?.[field] as T) ?? null;
}

export async function setGym(date: string, on: boolean) {
  if (redis) {
    if (on) await redis.sadd(P + "gym", date);
    else await redis.srem(P + "gym", date);
    return;
  }
  const s = mem.sets.get("gym") ?? new Set();
  if (on) s.add(date);
  else s.delete(date);
  mem.sets.set("gym", s);
}

async function gymAll(): Promise<string[]> {
  if (redis) return (await redis.smembers(P + "gym")) as string[];
  return [...(mem.sets.get("gym") ?? [])];
}

export async function getSettings(): Promise<Settings> {
  const raw = redis ? await redis.get<Partial<Settings>>(P + "settings") : (mem.strings.get("settings") as Partial<Settings>);
  return { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
}

export async function saveSettings(s: Partial<Settings>) {
  const merged = { ...(await getSettings()), ...s };
  if (redis) await redis.set(P + "settings", merged);
  else mem.strings.set("settings", merged);
  return merged;
}

export async function loadState(): Promise<AppState> {
  const [gym, food, workout, weigh, daily, settings] = await Promise.all([
    gymAll(),
    hgetall<AppState["food"][string]>("food"),
    hgetall<AppState["workout"][string]>("workout"),
    hgetall<AppState["weigh"][string]>("weigh"),
    hgetall<AppState["daily"][string]>("daily"),
    getSettings(),
  ]);
  return { gym: gym.sort(), food, workout, weigh, daily, settings };
}
