import "server-only";
import { ask, FAST_MODELS } from "./coach/gemini";
import { kvGet, kvSet } from "./db";
import { todayIST } from "./dates";
import { gymDates } from "./compute";
import { gymDecision } from "./plan";
import { narkandaView } from "./narkanda";
import type { AppState } from "./types";

/**
 * Fresh words for the Scriptable widgets, written by Gemini a few times a day (the layouts stay
 * fixed). Cached in KV for 4 hours; if Gemini fails the widgets use their own built-in lines.
 */
export interface WidgetLines {
  at: number;
  quote: { title: string; body: string };
  gym: string;
  control: string;
  countdown: string;
}

const KEY = "gym:widget:lines";
const MAX_AGE = 4 * 3600 * 1000;

const SCHEMA = {
  type: "object",
  properties: {
    quoteTitle: { type: "string" },
    quoteBody: { type: "string" },
    gym: { type: "string" },
    control: { type: "string" },
    countdown: { type: "string" },
  },
  required: ["quoteTitle", "quoteBody", "gym", "control", "countdown"],
};

export async function widgetLines(s: AppState): Promise<WidgetLines | null> {
  const cached = await kvGet<WidgetLines>(KEY).catch(() => null);
  if (cached && Date.now() - cached.at < MAX_AGE) return cached;
  const today = todayIST();
  const v = narkandaView(s, today);
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const facts = {
    timeIST: hm,
    narkandaDaysLeft: v.daysLeft,
    narkandaTrack: "3 km snowy track he couldn't finish last time; goal: climb to the top on 17 Dec 2027",
    weightNow: v.weight,
    kgLostSinceStart: v.kgLost,
    yearGoal: `30 kg more by 17 Dec 2027, ${v.year.kgLeft} kg left`,
    july110: `${v.milestone.kgLeft} kg left to 110 kg by 31 Jul 2027`,
    gymDoneToday: gymDates(s).includes(today),
    gymDayToday: gymDecision(s, today).gym,
    hardestTime: "6 PM hunger after office",
    hisLine: "Giving up is not in the blood, sir.",
  };
  const system = `You write very short lines for Anmol's iPhone home-screen widgets, in Roman Hinglish, in the voice of a tough but caring coach.
Rules: real numbers only from the facts; no gaali, no swearing, no slurs; nothing about his body or looks; nothing about relationships, sex or girls; never shame him; no emoji; no hashtags.
quoteTitle: one punchy line, at most 8 words. quoteBody: one sentence, at most 14 words, that backs it up.
gym: at most 7 words, about today's gym given the time and whether it's done.
control: at most 7 words, about putting the phone down and doing the work.
countdown: at most 6 words, about Narkanda.
Make every line different from the usual "no excuses" clichés; be specific to him.`;
  try {
    const { text } = await ask(system, [{ role: "user", parts: [{ text: `Facts: ${JSON.stringify(facts)}` }] }], 9_000, {
      schema: SCHEMA,
      models: FAST_MODELS,
      temperature: 1.1,
      maxTokens: 300,
    });
    const j = JSON.parse(text) as Record<string, string>;
    const clip = (x: unknown, n: number) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    const out: WidgetLines = {
      at: Date.now(),
      quote: { title: clip(j.quoteTitle, 70), body: clip(j.quoteBody, 120) },
      gym: clip(j.gym, 60),
      control: clip(j.control, 60),
      countdown: clip(j.countdown, 50),
    };
    if (!out.quote.title) throw new Error("empty");
    await kvSet(KEY, out, 2 * 86400).catch(() => {});
    return out;
  } catch {
    return cached ?? null;
  }
}
