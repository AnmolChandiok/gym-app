import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { applyProgram } from "./program";
import { DEFAULT_SETTINGS, type AppState, type CustomTask, type FocusData, type HomeView, type ProgramDoc, type PhotoMeta, type PlanUpdate, type Presence, type Settings } from "./types";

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
  presence?: Presence;
  plan?: PlanUpdate[];
  photos?: PhotoMeta[];
}

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  added: string;
  device?: string; // stable id from the browser, so re-subscribing replaces the old entry
  label?: string; // e.g. "iPhone", "Chrome on Mac"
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

const LOCK = "gym:db:lock";
const UNLOCK = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0";

/**
 * Load, change and save the data set as one step. On Redis two requests at once (the app saving
 * while the 15-minute job logs a gym day, or two widget taps) would otherwise each save their own
 * copy and the later one would wipe out the other's change.
 */
async function mutate(change: (d: Db) => void): Promise<Db> {
  if (!redis) {
    const d = await load();
    change(d);
    await write(d);
    return d;
  }
  const token = Math.random().toString(36).slice(2);
  for (let i = 0; (await redis.set(LOCK, token, { nx: true, px: 5000 })) !== "OK"; i++) {
    if (i >= 50) throw new Error("Database busy, try again");
    await new Promise((r) => setTimeout(r, 100));
  }
  try {
    const d = await load();
    change(d);
    await write(d);
    return d;
  } finally {
    await redis.eval(UNLOCK, [LOCK], [token]).catch(() => {});
  }
}

export async function hset(name: HashName, field: string, value: unknown) {
  await mutate((d) => {
    (d[name] as Record<string, unknown>)[field] = value;
  });
}

/** Change one entry starting from its saved value (e.g. add a food to today), in one locked step. */
export async function hupdate<T>(name: HashName, field: string, change: (cur: T | null) => T): Promise<T> {
  let out!: T;
  await mutate((d) => {
    const h = d[name] as Record<string, unknown>;
    out = change((h[field] as T) ?? null);
    h[field] = out;
  });
  return out;
}

export async function hdel(name: HashName, field: string) {
  await mutate((d) => {
    delete (d[name] as Record<string, unknown>)[field];
  });
}

export async function setGym(date: string, on: boolean) {
  await mutate((d) => {
    const s = new Set(d.gym);
    if (on) s.add(date);
    else s.delete(date);
    d.gym = [...s].sort();
  });
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await load()).settings };
}

export async function saveSettings(s: Partial<Settings>) {
  const d = await mutate((d) => {
    d.settings = { ...d.settings, ...s };
  });
  return { ...DEFAULT_SETTINGS, ...d.settings };
}

export async function loadState(): Promise<AppState> {
  const [d, program, tasks, focus, home] = await Promise.all([load(), getProgram(), getTasks(), getFocus(), getHome()]);
  applyProgram(program);
  return {
    program,
    tasks,
    focus,
    home: homeView(home),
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
  // One entry per device: a phone that turns reminders on again replaces its old entry.
  if (sub.device) {
    for (const old of await listPush()) if (old.device === sub.device && old.endpoint !== sub.endpoint) await removePush(old.endpoint);
  }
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

// ---------- Gym presence (15-minute stay) ----------
const PRESENCE_KEY = "gym:presence";

export async function getPresence(): Promise<Presence> {
  if (redis) return (await redis.get<Presence>(PRESENCE_KEY)) ?? {};
  return { ...(read().presence ?? {}) };
}

export async function setPresence(p: Presence) {
  if (redis) {
    await redis.set(PRESENCE_KEY, p);
    return;
  }
  const d = read();
  d.presence = p;
  await write(d);
}

// ---------- Plan updates (written by Claude through /api/plan) ----------
const PLAN_KEY = "gym:plan";

export async function listPlan(): Promise<PlanUpdate[]> {
  const list = redis ? ((await redis.get<PlanUpdate[]>(PLAN_KEY)) ?? []) : [...(read().plan ?? [])];
  return list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export async function savePlan(list: PlanUpdate[]) {
  const trimmed = list.slice(0, 200);
  if (redis) {
    await redis.set(PLAN_KEY, trimmed);
    return;
  }
  const d = read();
  d.plan = trimmed;
  await write(d);
}

// ---------- Progress photos (compressed in the browser before upload) ----------
const PHOTO_META = "gym:photos"; // hash id -> PhotoMeta
const PHOTO_PREFIX = "gym:photo:"; // gym:photo:<id> -> data URL
const PHOTO_DIR = path.join(process.cwd(), ".data", "photos");

export async function listPhotos(): Promise<PhotoMeta[]> {
  const list = redis
    ? Object.values((await redis.hgetall<Record<string, PhotoMeta>>(PHOTO_META)) ?? {})
    : [...(read().photos ?? [])];
  return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
}

export async function addPhoto(meta: PhotoMeta, dataUrl: string) {
  if (redis) {
    await redis.set(PHOTO_PREFIX + meta.id, dataUrl);
    await redis.hset(PHOTO_META, { [meta.id]: meta });
    return;
  }
  fs.mkdirSync(PHOTO_DIR, { recursive: true });
  fs.writeFileSync(path.join(PHOTO_DIR, `${meta.id}.txt`), dataUrl);
  const d = read();
  d.photos = [...(d.photos ?? []), meta];
  await write(d);
}

export async function getPhoto(id: string): Promise<string | null> {
  if (!/^[a-z0-9]{6,32}$/.test(id)) return null;
  if (redis) return (await redis.get<string>(PHOTO_PREFIX + id)) ?? null;
  try {
    return fs.readFileSync(path.join(PHOTO_DIR, `${id}.txt`), "utf8");
  } catch {
    return null;
  }
}

export async function deletePhoto(id: string) {
  if (!/^[a-z0-9]{6,32}$/.test(id)) return;
  if (redis) {
    await redis.del(PHOTO_PREFIX + id);
    await redis.hdel(PHOTO_META, id);
    return;
  }
  try {
    fs.unlinkSync(path.join(PHOTO_DIR, `${id}.txt`));
  } catch {}
  const d = read();
  d.photos = (d.photos ?? []).filter((p) => p.id !== id);
  await write(d);
}

// ---------- Notification history (for the dashboard) ----------
export interface SentLog {
  at: string; // ISO time
  date: string; // India date
  slot: string; // morning, coach, test, custom, plusone…
  title: string;
  body: string;
  sent: number;
  failed: number;
}
const HIST_KEY = "gym:pushhist";

export async function logSent(e: SentLog) {
  if (redis) {
    await redis.lpush(HIST_KEY, e);
    await redis.ltrim(HIST_KEY, 0, 499);
    return;
  }
  const d = read() as Db & { hist?: SentLog[] };
  d.hist = [e, ...(d.hist ?? [])].slice(0, 500);
  await write(d);
}

export async function listSent(limit = 200): Promise<SentLog[]> {
  if (redis) return ((await redis.lrange<SentLog>(HIST_KEY, 0, limit - 1)) ?? []) as SentLog[];
  return ((read() as Db & { hist?: SentLog[] }).hist ?? []).slice(0, limit);
}

// ---------- Small key/value store (Coach chats) ----------
type KvDb = Db & { kv?: Record<string, unknown> };

export async function kvGet<T>(key: string): Promise<T | null> {
  if (redis) return (await redis.get<T>(key)) ?? null;
  const v = (read() as KvDb).kv?.[key];
  return v === undefined ? null : (structuredClone(v) as T);
}

export async function kvSet(key: string, value: unknown, exSeconds?: number) {
  if (redis) {
    if (exSeconds) await redis.set(key, value, { ex: exSeconds });
    else await redis.set(key, value);
    return;
  }
  const d = read() as KvDb;
  d.kv = { ...(d.kv ?? {}), [key]: structuredClone(value) };
  await write(d);
}

export async function kvDel(key: string) {
  if (redis) {
    await redis.del(key);
    return;
  }
  const d = read() as KvDb;
  if (d.kv) delete d.kv[key];
  await write(d);
}

// ---------- Imported program and tasks (Dashboard → Import a plan) ----------
const PROGRAM_KEY = "gym:program";
const TASKS_KEY = "gym:tasks";

export async function getProgram(): Promise<ProgramDoc | null> {
  return kvGet<ProgramDoc>(PROGRAM_KEY);
}
export async function saveProgram(p: ProgramDoc | null) {
  if (p) await kvSet(PROGRAM_KEY, p);
  else await kvDel(PROGRAM_KEY);
  applyProgram(p);
}
export async function getTasks(): Promise<CustomTask[]> {
  return (await kvGet<CustomTask[]>(TASKS_KEY)) ?? [];
}
export async function saveTasks(t: CustomTask[]) {
  await kvSet(TASKS_KEY, t.slice(0, 60));
}

// ---------- Focus streak and home presence ----------
const FOCUS_KEY = "gym:focus";
const HOME_KEY = "gym:home";

export async function getFocus(): Promise<FocusData> {
  return (await kvGet<FocusData>(FOCUS_KEY)) ?? { start: new Date().toISOString(), best: 0, urges: 0, slips: [] };
}
export async function saveFocus(f: FocusData) {
  await kvSet(FOCUS_KEY, f);
}

export interface HomeState {
  atHome: boolean;
  since?: number; // ms, when you got home
  lastSeen?: number; // ms, last sign you're home (open app)
  via?: "shortcut" | "app";
  greeted?: string; // date the "you're home" focus message went out
  lastFocusAt?: number; // ms, last focus reminder sent (they stay 45+ min apart)
  lastNudgeAt?: number; // ms, last app-open pop-up
  lastShortcutAt?: number; // ms, last Arrive/Leave Home shortcut
  lastNudgeCallAt?: number; // ms, last time the app-open shortcut asked
  nudgeN?: number; // rotates through the pop-up messages
}
export async function getHome(): Promise<HomeState> {
  return (await kvGet<HomeState>(HOME_KEY)) ?? { atHome: false };
}
export async function setHome(h: HomeState) {
  await kvSet(HOME_KEY, h);
}
/**
 * Are you home right now? A Shortcuts arrival counts until a "leave" (or 20 hours, in case a
 * leave was missed). A sighting from the open app counts for 3 hours.
 */
export function homeView(h: HomeState, now = Date.now()): HomeView {
  const fresh = h.via === "shortcut" ? !!h.since && now - h.since < 20 * 3600_000 : !!h.lastSeen && now - h.lastSeen < 3 * 3600_000;
  return { atHome: h.atHome && fresh, since: h.since, via: h.via };
}
