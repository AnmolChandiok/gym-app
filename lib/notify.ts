import { cleanStreak, daysSinceGym, gymDates, gymDaysInMonth, gymDaysThisWeek, latestWeight, proteinOn, sessionPlan, weekStreak } from "./compute";
import { addDays, daysBetween, isMonday } from "./dates";
import BANK, { type Msg } from "./messages";
import { gymDecision, timeLabel } from "./plan";
import { DAY_ORDER, dayOf } from "./program";
import { upcoming } from "./upcoming";
import type { AppState } from "./types";
import { nextMilestone, streakDays } from "./focus";
import { NARKANDA_TIMES } from "./narkanda";

export interface Notification {
  id: string; // unique per day (used to send each one only once)
  slot: string;
  aiOnly?: boolean; // written only by Gemini when sent; skipped (retried) if Gemini can't
  index?: number; // which message from the slot's list (for testing variety)
  at: number; // minutes after midnight, India time
  title: string;
  body: string;
  url: string;
}

const EPOCH = "2026-01-01";
const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Small deterministic PRNG so each slot has its own fixed shuffled order. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const orderCache = new Map<string, number[]>();
function order(slot: string, n: number) {
  const k = `${slot}:${n}`;
  if (!orderCache.has(k)) {
    const rnd = seeded(slot);
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    orderCache.set(k, a);
  }
  return orderCache.get(k)!;
}

function fill(m: Msg, vars: Record<string, string | number | null | undefined>) {
  let ok = true;
  const f = (s: string) =>
    s.replace(/\{(\w+)\}/g, (_, k) => {
      const v = vars[k];
      if (v === undefined || v === null || v === "") {
        ok = false;
        return "";
      }
      return String(v);
    });
  const title = f(m.t);
  const body = f(m.b);
  return ok ? { title, body } : null;
}

/**
 * The message for a slot on a given "turn". Each slot walks its own shuffled list, one message
 * per turn, so nothing repeats until the whole list has been used (95+ days for daily slots).
 * If a message needs a number we don't have, the next one in the list is used instead.
 */
export function pick(slot: string, turn: number, vars: Record<string, string | number | null | undefined>) {
  const bank = BANK[slot] ?? [];
  if (!bank.length) return null;
  const ord = order(slot, bank.length);
  for (let k = 0; k < bank.length; k++) {
    const m = bank[ord[(((turn + k) % bank.length) + bank.length) % bank.length]];
    const r = fill(m, vars);
    if (r) return { ...r, src: m.src, index: ord[(((turn + k) % bank.length) + bank.length) % bank.length] };
  }
  return null;
}

function hhmmLabel(hhmm: string) {
  return timeLabel(hhmm);
}

/** Every notification planned for a day, with live numbers, in time order. */
const AI_PLACEHOLDER = { title: "Personal push", body: "Gemini writes this from your data when it's sent." };

/**
 * AI-only gym pushes: evenly spread through the morning (4–8 AM) and evening (6–8 PM) windows,
 * plus two midday check-ins. They stop for the day once the gym is logged (or you're there).
 */
function aiPushes(s: AppState, date: string, opts: { atGym?: boolean }): Notification[] {
  const st = s.settings;
  if (!st.aiPushOn) return [];
  const out: Notification[] = [];
  const went = gymDates(s).includes(date) || !!opts.atGym;
  const n = Math.min(4, Math.max(1, Math.round(st.aiPushPerWindow || 3)));
  const windows: [string, string, string][] = [
    ["aiGymAM", st.aiAmFrom, st.aiAmTo],
    ["aiGymPM", st.aiPmFrom, st.aiPmTo],
  ];
  for (const [slot, from, to] of windows) {
    if (went) continue;
    const a = mins(from);
    const b = mins(to);
    if (!(b > a)) continue;
    const step = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const at = Math.round(a + i * step);
      out.push({ id: `${slot}${i + 1}`, slot, aiOnly: true, at, ...AI_PLACEHOLDER, url: "/" });
    }
  }
  if (st.aiMidday) {
    for (const [i, t] of [["1", "12:30"], ["2", "15:30"]] as const) out.push({ id: `aiMid${i}`, slot: "aiMid", aiOnly: true, at: mins(t), ...AI_PLACEHOLDER, url: "/" });
  }
  return out;
}

/**
 * Narkanda pushes: 10 a day at NARKANDA_TIMES, written by Gemini from his data and the Narkanda goal.
 * They keep coming after the gym is logged (the angle moves to food, protein, the 110 kg July target).
 */
function narkandaPushes(s: AppState): Notification[] {
  if (!s.settings.narkandaOn) return [];
  return NARKANDA_TIMES.map((t, i) => ({
    id: `aiNark${i + 1}`,
    slot: "aiNark",
    aiOnly: true,
    index: i,
    at: mins(t),
    title: "Narkanda",
    body: "Gemini writes this from your data when it's sent.",
    url: "/?go=narkanda",
  }));
}

function focusVars(s: AppState) {
  const f = s.focus;
  const days = streakDays(f);
  const m = nextMilestone(days);
  return { name: s.settings.name || "champ", streak: days, best: Math.max(f?.best ?? 0, days), urges: f?.urges ?? 0, next: m.next, toNext: m.toNext };
}

/** A focus (no-fap streak) message from the library, for the "you just got home" reminder. */
export function focusMessage(s: AppState, slot: string) {
  return pick(slot, daysBetween(EPOCH, new Date().toISOString().slice(0, 10)), focusVars(s));
}

/**
 * Focus reminders: only when the planner is told you're at home (opts.home), and only after
 * settings.focusFrom (8 PM by default). The 15-minute sender checks home presence each run.
 */
function focusNotifications(s: AppState, date: string, day: number): Notification[] {
  const st = s.settings;
  if (!st.focusOn || !st.focusNotify) return [];
  const from = mins(st.focusFrom);
  const out: Notification[] = [];
  const slots: [string, number][] = [
    ["focusArrive", from], // already home at focus time (getting home later sends it on arrival)
    ["focusEvening", Math.max(from + 30, mins("20:30"))],
    ["focusLate", Math.max(from + 60, mins("22:15"))],
    ["focusNight", Math.max(from + 90, mins("23:30"))],
  ];
  for (const [slot, at] of slots) {
    if (at > mins("23:50")) continue;
    const m = pick(slot, day, focusVars(s));
    if (m) out.push({ id: slot, slot, at, index: m.index, title: m.title, body: m.body, url: "/?go=focus" });
  }
  return out;
}

export function planNotifications(s: AppState, date: string, opts: { essentialsOnly?: boolean; home?: boolean; atGym?: boolean } = {}): Notification[] {
  const st = s.settings;
  const day = daysBetween(EPOCH, date);
  const { protein } = proteinOn(s, date);
  const d = s.daily[date] ?? {};
  const water = d.water ?? 0;
  const steps = d.steps ?? 0;
  const since = daysSinceGym(s, date);
  const gd = gymDecision(s, date);
  const plan = sessionPlan(s, date);
  const wentToday = gymDates(s).includes(date);
  const w = latestWeight(s);
  const cs = cleanStreak(s, date);
  const nextGym = upcoming(s, date).find((u) => u.title.startsWith("Gym"));
  const nextLabel = nextGym
    ? `${nextGym.title.replace("Gym · ", "")} on ${new Date(`${nextGym.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" })}`
    : `Day ${plan.day}`;
  const tomorrowGym = gymDecision(s, addDays(date, 1)).gym;

  const vars = {
    name: st.name || "champ",
    dayPlan: gd.gym ? `Day ${plan.day} · ${dayOf(plan.day).title}` : "Recovery day",
    since: since ?? null,
    toGo: Math.max(0, Math.round((w.weight - st.goalWeight) * 10) / 10),
    streak: weekStreak(s, date, st.gymPerWeek),
    protein,
    need: null as number | null,
    left: Math.max(0, st.proteinTarget - protein),
    target: st.proteinTarget,
    water,
    waterTarget: st.waterTarget,
    steps: steps.toLocaleString("en-IN"),
    stepsLeft: Math.max(0, st.stepsTarget - steps).toLocaleString("en-IN"),
    day: plan.day,
    dayTitle: dayOf(plan.day).title,
    gymTime: hhmmLabel(st.gymTime),
    next: nextLabel,
    month: gymDaysInMonth(s, date),
    week: gymDaysThisWeek(s, date),
    weekTarget: st.gymPerWeek,
    clean: cs,
    toUnlock: Math.max(0, 6 - cs),
    tomorrow: tomorrowGym ? `Day ${DAY_ORDER[(DAY_ORDER.indexOf(plan.day) + 1) % DAY_ORDER.length]}` : "rest day",
    last: w.weight,
  };

  const out: Notification[] = [];
  const add = (slot: string, at: number, url: string, extra: Record<string, string | number | null> = {}, turn = day, essential = false) => {
    if (opts.essentialsOnly && !essential) return;
    const m = pick(slot, turn, { ...vars, ...extra });
    if (!m) return;
    out.push({ id: slot, slot, at, index: m.index, title: m.title, body: m.body, url: m.src ? `https://www.youtube.com/watch?v=${m.src}` : url });
  };

  const ai = st.aiPushOn;
  if (!ai) add("morning", mins("06:45"), "/");
  if (isMonday(date) && !s.weigh[date]) add("weigh", mins("07:00"), "/?go=weigh", {}, Math.floor(day / 7), true);
  if (cs === 6 && !d.cheat) add("cheat", mins("09:00"), "/", {}, day, true);
  if (protein < 40) add("breakfast", mins("08:00"), "/?go=food", { need: 40 - protein }, day, true);
  if (water < 1.5) add("water", mins("10:00"), "/");
  if (since !== null && since >= 4 && !wentToday) add("gap", mins("10:15"), "/", {}, day, true);
  add("coach", mins("11:30"), "/");
  if (protein < 85) add("lunch", mins("13:30"), "/?go=food", { need: 85 - protein });
  if (steps < 4000) add("walk", mins("16:00"), "/");
  if (gd.gym && !wentToday && !ai) add("gym", Math.max(0, mins(st.gymTime) - 30), "/?go=workout", {}, day, true);
  if (!gd.gym && !wentToday) add("rest", mins("18:00"), "/");
  if (protein < st.proteinTarget) add("dinner", mins("20:00"), "/?go=food");
  if (typeof d.clean !== "boolean" && !d.cheat) add("close", mins("22:00"), "/?go=close", {}, day, true);
  add("sleep", mins("22:45"), "/");
  if (opts.home) out.push(...focusNotifications(s, date, day));
  // Narkanda mode replaces the AI gym pushes, so the AI sends 10 a day, not 16+.
  if (st.narkandaOn) out.push(...narkandaPushes(s));
  else out.push(...aiPushes(s, date, opts));

  return out.sort((a, b) => a.at - b.at);
}

/** Notifications due now: started within the last 90 minutes. */
export function dueNotifications(s: AppState, date: string, now: number, opts: { essentialsOnly?: boolean; home?: boolean; atGym?: boolean } = {}) {
  return planNotifications(s, date, opts).filter((n) => now >= n.at && now < n.at + 90);
}

/** The "+1 gym day" message (sent when a gym day gets logged automatically). */
export function plusOneMessage(s: AppState, date: string) {
  const total = gymDates(s).length;
  return pick("plusone", total, {
    month: gymDaysInMonth(s, date),
    week: gymDaysThisWeek(s, date),
    weekTarget: s.settings.gymPerWeek,
    streak: weekStreak(s, date, s.settings.gymPerWeek),
  });
}

export { mins };
