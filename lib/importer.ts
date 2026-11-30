import "server-only";
import { getProgram, getSettings, getTasks, kvDel, kvGet, kvSet, listPlan, savePlan, saveProgram, saveSettings, saveTasks } from "./db";
import { todayIST } from "./dates";
import { ask } from "./coach/gemini";
import { applyProgram, DEFAULT_PROGRAM, DAY_ORDER, PROGRAM, type Exercise } from "./program";
import type { CustomTask, PainKey, PlanUpdate, ProgramDoc, Settings } from "./types";

/**
 * "Import a plan": paste a workout/diet plan written by any AI (ChatGPT, Claude, Gemini…) or a
 * coach, and Gemini turns it into changes this app understands: targets, the workout days, and
 * daily tasks. Nothing changes until you press Apply, and the last import can be undone.
 */

export interface Proposal {
  summary: string;
  settings: Partial<Settings>;
  program: ProgramDoc | null;
  tasks: CustomTask[];
  replaceTasks: boolean;
  notes: string[]; // things in the plan the app can't track
  warnings: string[]; // safety flags (knees, hip, back…)
}

const TARGETS = ["proteinTarget", "kcalTarget", "waterTarget", "stepsTarget", "gymPerWeek", "gymTime", "goalWeight", "goalDate"] as const;
const RANGES: Record<string, [number, number]> = {
  proteinTarget: [40, 400],
  kcalTarget: [1000, 6000],
  waterTarget: [1, 8],
  stepsTarget: [1000, 40000],
  gymPerWeek: [1, 7],
  goalWeight: [40, 250],
};

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "One or two sentences: what this plan changes, in plain English." },
    targets: {
      type: "object",
      description: "Only targets the plan actually states. Leave a field out if the plan doesn't give it.",
      properties: {
        proteinTarget: { type: "number", description: "grams per day" },
        kcalTarget: { type: "number", description: "kcal per day" },
        waterTarget: { type: "number", description: "litres per day" },
        stepsTarget: { type: "number", description: "steps per day" },
        gymPerWeek: { type: "integer" },
        gymTime: { type: "string", description: "HH:MM 24h" },
        goalWeight: { type: "number", description: "kg" },
        goalDate: { type: "string", description: "YYYY-MM-DD" },
      },
    },
    hasWorkout: { type: "boolean", description: "true only if the plan gives specific workout days with exercises" },
    days: {
      type: "array",
      description: "Workout days in order (max 7). Empty if hasWorkout is false.",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "short, e.g. 'Push + Legs' or 'Upper body'" },
          exercises: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                kind: { type: "string", enum: ["weight", "cardio"] },
                repsMin: { type: "integer", description: "lowest reps, or minutes for cardio" },
                repsMax: { type: "integer", description: "highest reps, or minutes for cardio" },
                startKg: { type: "number", description: "starting weight if the plan says it" },
                cue: { type: "string", description: "short form tip or note (sets, tempo, rest) if given" },
              },
              required: ["name", "kind", "repsMin", "repsMax"],
            },
          },
        },
        required: ["title", "exercises"],
      },
    },
    tasks: {
      type: "array",
      description: "Recurring daily habits/to-dos from the plan that the app should remind about and let the user tick off (supplements, stretching, meal prep, sleep routine, cardio on rest days…). NOT protein/water/steps/weigh-in/gym check-in: the app already tracks those.",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "short imperative, e.g. 'Creatine 5 g'" },
          detail: { type: "string" },
          time: { type: "string", description: "HH:MM 24h, best time of day" },
          days: { type: "array", items: { type: "integer" }, description: "0=Sun..6=Sat; empty = every day" },
          gymDaysOnly: { type: "boolean" },
        },
        required: ["title"],
      },
    },
    replaceTasks: { type: "boolean", description: "true if this is a complete new plan that should replace earlier imported tasks" },
    notes: { type: "array", items: { type: "string" }, description: "Parts of the plan the app can't track (e.g. a full meal plan), summarised briefly" },
    warnings: {
      type: "array",
      items: { type: "string" },
      description: "Safety concerns for THIS user (bad knees, left hip, lower back, 139 kg): heavy barbell squats/deadlifts, jumping, running on concrete, crash diets under 1500 kcal, etc.",
    },
  },
  required: ["summary", "hasWorkout", "days", "tasks", "notes", "warnings"],
};

function context(settings: Settings, tasks: CustomTask[]) {
  const prog = DAY_ORDER.map((k) => `Day ${k} (${PROGRAM[k].title}): ${PROGRAM[k].exercises.map((e) => `${e.name} ${e.reps[0]}-${e.reps[1]}`).join("; ")}`).join("\n");
  return `You convert a fitness plan (written by another AI, a coach, or the user) into structured changes for a personal gym tracker app.

The user: Anmol, Delhi, about 139 kg, goal ${settings.goalWeight} kg. Has knee, left hip and lower-back issues, so the current program is machine/cable based. Trains at Cult Rajouri Garden.

Current targets: protein ${settings.proteinTarget} g, ${settings.kcalTarget} kcal, water ${settings.waterTarget} L, ${settings.stepsTarget} steps, gym ${settings.gymPerWeek}x/week at ${settings.gymTime}, goal ${settings.goalWeight} kg by ${settings.goalDate}.
Current program:
${prog}
Current extra daily tasks: ${tasks.length ? tasks.map((t) => t.title).join(", ") : "none"}.

Rules:
- Use ONLY what the plan says. Don't invent targets, exercises or tasks. Leave out anything not stated.
- Copy numbers exactly (convert units: lbs→kg, oz→ml→L, "1 gallon"→3.8 L).
- Rep ranges: "3x10" → repsMin 10, repsMax 10; "8-12" → 8 and 12. Cardio: minutes.
- The app decides sets itself (2 in restart weeks, 3 later), so put the plan's sets in the cue if useful.
- If a day is "rest" or "active recovery", don't make it a workout day; turn its activity into a task if it has one.
- Flag anything risky for his knees/hip/back or a very low calorie target in warnings (still convert it).
- Today is ${todayIST()}.`;
}

const PAIN_WORDS: [RegExp, PainKey[]][] = [
  [/squat|lunge|leg press|step.?up|jump|split/i, ["knee", "hip"]],
  [/leg ext/i, ["knee"]],
  [/deadlift|good morning|back ext|hyperext|bent.?over|t.?bar/i, ["back"]],
  [/\brows?\b|rowing|pull.?up|\bchin|curl|farmer|shrug|\bhang/i, ["grip"]],
  [/hip thrust|glute bridge|abduct|adduct/i, ["hip"]],
  [/overhead|military|shoulder press/i, ["back"]],
];

const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const FILLER = new Set(["machine", "cable", "seated", "the", "with", "and", "on", "db", "dumbbell"]);
const words = (s: string) => new Set(norm(s).split(" ").map((w) => w.replace(/(es|s)$/, "")).filter((w) => w && !FILLER.has(w)));
/** Same exercise, different wording: "Face pulls" = "Cable face pull", "Seated shoulder press machine" = "Machine shoulder press". */
function sameExercise(a: string, b: string) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return false;
  const shared = [...A].filter((w) => B.has(w)).length;
  return shared === Math.min(A.size, B.size) && shared >= Math.max(1, Math.max(A.size, B.size) - 1);
}

/** Reuse the built-in exercise (same id → keeps your history and progression) when the name matches. */
function toExercise(e: { name: string; kind?: string; repsMin?: number; repsMax?: number; startKg?: number; cue?: string }, used: Set<string>): Exercise {
  const all = [...Object.values(DEFAULT_PROGRAM), ...Object.values(PROGRAM)].flatMap((d) => d.exercises);
  const n = norm(e.name);
  const known = all.find((x) => norm(x.name) === n) ?? all.find((x) => sameExercise(x.name, e.name));
  const cardio = e.kind === "cardio";
  let lo = Math.round(Number(e.repsMin) || (cardio ? 15 : 8));
  let hi = Math.round(Number(e.repsMax) || lo);
  lo = Math.max(1, Math.min(lo, cardio ? 120 : 100));
  hi = Math.max(lo, Math.min(hi, cardio ? 120 : 100));
  let id = known?.id ?? (n.replace(/ /g, "_").slice(0, 32) || "ex");
  while (used.has(id)) id += "_2";
  used.add(id);
  return {
    id,
    name: e.name.trim().slice(0, 60),
    kind: cardio ? "cardio" : "weight",
    reps: [lo, hi],
    step: cardio ? 0 : known?.step ?? (/dumbbell|db\b|curl|raise|fly/i.test(e.name) ? 1 : 2.5),
    start: cardio ? 0 : Math.max(0, Number(e.startKg) || known?.start || 10),
    watch: known?.watch ?? [...new Set(PAIN_WORDS.filter(([re]) => re.test(e.name)).flatMap(([, w]) => w))],
    cue: e.cue?.trim().slice(0, 120) || known?.cue,
  };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Ask Gemini to read the plan, then check every value before showing it. */
export async function preview(text: string, source: string): Promise<Proposal> {
  const [settings, tasks, current] = await Promise.all([getSettings(), getTasks(), getProgram()]);
  applyProgram(current);
  const { text: raw } = await ask(context(settings, tasks), [{ role: "user", parts: [{ text: `PLAN:\n${text.slice(0, 30_000)}` }] }], 50_000, {
    schema: SCHEMA,
    temperature: 0.2,
    maxTokens: 6000,
    perModelMs: 30_000,
  });
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw);
  } catch {
    throw new Error("Gemini's answer wasn't readable. Try again, or paste a shorter part of the plan.");
  }

  const t = (j.targets ?? {}) as Record<string, unknown>;
  const set: Partial<Settings> = {};
  for (const k of TARGETS) {
    const v = t[k];
    if (v === undefined || v === null || v === "") continue;
    if (k === "gymTime") {
      if (typeof v === "string" && HHMM.test(v)) set.gymTime = v;
    } else if (k === "goalDate") {
      if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v > todayIST()) set.goalDate = v;
    } else {
      const n = Number(v);
      const [lo, hi] = RANGES[k];
      if (Number.isFinite(n) && n >= lo && n <= hi) (set as Record<string, number>)[k] = k === "gymPerWeek" || k === "stepsTarget" || k === "kcalTarget" || k === "proteinTarget" ? Math.round(n) : Math.round(n * 10) / 10;
    }
  }
  // Only keep what actually changes.
  for (const k of Object.keys(set) as (keyof Settings)[]) if (set[k] === settings[k]) delete set[k];

  let program: ProgramDoc | null = null;
  const days = Array.isArray(j.days) ? (j.days as { title?: string; exercises?: unknown[] }[]) : [];
  if (j.hasWorkout && days.length) {
    const used = new Set<string>();
    const keys = "ABCDEFG".split("");
    const doc: ProgramDoc = { days: {}, order: [], source, updatedAt: new Date().toISOString() };
    days.slice(0, 7).forEach((d, i) => {
      const ex = (Array.isArray(d.exercises) ? d.exercises : []).slice(0, 12).map((e) => toExercise(e as Parameters<typeof toExercise>[0], used));
      if (!ex.length) return;
      const k = keys[doc.order.length];
      doc.days[k] = { title: String(d.title || `Day ${k}`).slice(0, 40), exercises: ex };
      doc.order.push(k);
    });
    if (doc.order.length) program = doc;
  }

  const outTasks: CustomTask[] = (Array.isArray(j.tasks) ? (j.tasks as Record<string, unknown>[]) : []).slice(0, 20).flatMap((x, i) => {
    const title = typeof x.title === "string" ? x.title.trim().slice(0, 60) : "";
    if (!title) return [];
    const dd = Array.isArray(x.days) ? [...new Set((x.days as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))] : [];
    return [
      {
        id: `${Date.now().toString(36)}${i}`,
        title,
        detail: typeof x.detail === "string" ? x.detail.trim().slice(0, 140) || undefined : undefined,
        time: typeof x.time === "string" && HHMM.test(x.time) ? x.time : undefined,
        days: dd.length && dd.length < 7 ? dd.sort() : undefined,
        gymDaysOnly: x.gymDaysOnly === true || undefined,
        from: todayIST(),
      },
    ];
  });

  const strings = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => (x as string).trim().slice(0, 240)).slice(0, n) : []);
  return {
    summary: typeof j.summary === "string" ? j.summary.slice(0, 400) : "Imported plan",
    settings: set,
    program,
    tasks: outTasks,
    replaceTasks: j.replaceTasks === true,
    notes: strings(j.notes, 8),
    warnings: strings(j.warnings, 8),
  };
}

interface LastImport {
  at: string;
  planId: string;
  prevProgram: ProgramDoc | null;
  prevTasks: CustomTask[];
  prevSettings: Partial<Settings>;
}
const LAST = "gym:import:last";

/** Apply the parts you ticked. Remembers what was there before, so Undo can put it back. */
export async function apply(p: Proposal, parts: { settings: boolean; program: boolean; tasks: boolean }, source: string) {
  const [before, prevProgram, prevTasks] = await Promise.all([getSettings(), getProgram(), getTasks()]);
  const applied: PlanUpdate["applied"] = {};
  const prevSettings: Partial<Settings> = {};
  const lines: string[] = [p.summary];

  if (parts.settings && Object.keys(p.settings).length) {
    const clean: Partial<Settings> = {};
    for (const k of TARGETS) if (k in p.settings) (clean as Record<string, unknown>)[k] = p.settings[k];
    await saveSettings(clean);
    for (const k of Object.keys(clean) as (keyof Settings)[]) {
      applied[k] = { from: before[k], to: clean[k] };
      (prevSettings as Record<string, unknown>)[k] = before[k];
    }
  }
  if (parts.program && p.program) {
    await saveProgram({ ...p.program, source, updatedAt: new Date().toISOString() });
    lines.push(`Workout: ${p.program.order.map((k) => `Day ${k} ${p.program!.days[k].title}`).join(", ")}.`);
  }
  if (parts.tasks && p.tasks.length) {
    await saveTasks(p.replaceTasks ? p.tasks : [...prevTasks, ...p.tasks]);
    lines.push(`Daily tasks: ${p.tasks.map((t) => t.title).join(", ")}.`);
  }
  if (p.notes.length) lines.push(`Not tracked in the app: ${p.notes.join("; ")}`);

  const u: PlanUpdate = {
    id: Math.random().toString(36).slice(2, 12),
    date: todayIST(),
    kind: "update",
    title: `Imported plan${source ? ` · ${source}` : ""}`.slice(0, 120),
    body: lines.join("\n").slice(0, 4000),
    at: new Date().toISOString(),
    applied: Object.keys(applied).length ? applied : undefined,
  };
  await savePlan([u, ...(await listPlan())]);
  await kvSet(LAST, { at: u.at!, planId: u.id, prevProgram, prevTasks, prevSettings } satisfies LastImport);
  return u;
}

/** Put back the program, tasks and targets from before the last import. */
export async function undoLast() {
  const last = await kvGet<LastImport>(LAST);
  if (!last) throw new Error("Nothing to undo.");
  await saveProgram(last.prevProgram);
  await saveTasks(last.prevTasks);
  if (Object.keys(last.prevSettings).length) await saveSettings(last.prevSettings);
  await savePlan((await listPlan()).filter((x) => x.id !== last.planId));
  await kvDel(LAST);
  return true;
}

export async function lastImport() {
  return kvGet<LastImport>(LAST);
}
