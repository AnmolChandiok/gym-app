import "server-only";
import { cleanStreak, daysSinceGym, gymDaysThisWeek, latestWeight, proteinOn, sessionPlan } from "./compute";
import { gymDecision } from "./plan";
import { dayOf } from "./program";
import { nextMilestone, streakDays } from "./focus";
import { listSent } from "./db";
import { ask, FAST_MODELS } from "./coach/gemini";
import type { AppState } from "./types";

/**
 * Gemini rewrites a notification at send time: same job, today's real numbers, a fresh angle
 * every time. Brutally honest about the excuse, then a clear push to act. If Gemini is slow or
 * down, the original message is sent instead (this returns null).
 */

const PURPOSE: Record<string, string> = {
  morning: "Wake-up message: set the tone for today and name today's plan.",
  weigh: "Monday weigh-in: step on the scale now, before food or water.",
  cheat: "6 clean days done: the cheat MEAL is unlocked. One meal, not a day; dinner stays clean.",
  breakfast: "Breakfast protein is low: eat {need} g protein now.",
  water: "Water is low this morning: drink now.",
  gap: "It's been {since} days since the gym: break the gap today.",
  coach: "A lesson from Mukesh Gahlot's videos (keep the lesson's point exactly; the link opens the video).",
  lunch: "Lunch protein is behind: {need} g more at lunch.",
  walk: "Steps are low this afternoon: go walk.",
  gym: "Gym in 30 minutes: get up and go. Name the day's workout.",
  rest: "Recovery day: rest properly, walk, eat protein. No guilt, no junk.",
  dinner: "Protein still short tonight: close the gap at dinner.",
  close: "Close the day: mark today clean or off-plan in the app. Honesty.",
  sleep: "Bed by 11: put the phone down.",
  plusone: "A gym day just got logged automatically: celebrate, but push for the next one.",
  focusArrive: "FOCUS: he just got home for the evening. Protect his no-fap streak tonight: set up the evening so the urge has no room (phone out of the bedroom, plan the night).",
  focusEvening: "FOCUS: evening urge window. Remind him the urge passes in ~10 minutes; give one concrete urge-breaker.",
  focusLate: "FOCUS: late night, the danger hour for his streak. Phone out of the bedroom, lights out plan.",
  focusNight: "FOCUS: near midnight. Lock in the day: phone away, sleep now.",
};

const SPICE: Record<number, string> = {
  1: `Firm and direct, like a strict coach. No swearing, no roasting. Example feel: "60 of 160 g. Dinner decides today. Whey + paneer, now."`,
  2: `Brutally honest friend. Call out the excuse, use his real numbers against him, light roasting, mild Hinglish slang ('bhai', 'chal', 'bakwaas band'). Stings a bit, then pushes. Example feel: "Bhai 4 din. Netflix ne tujhe kitne kg diye? Shoes pehen, 6:30 Cult."`,
  3: `SAVAGE. Painful to read. Hit the exact excuse he's telling himself, the gap between who he says he is and what his numbers show, the guy who keeps 'starting Monday'. Heavy Hinglish slang, mild swearing ('saale', 'bakchodi', 'kya bawasir hai'), sarcasm, rhetorical questions. Every word should make him uncomfortable, then the last line turns it into fire. Example feel: "4 din se 'kal pakka'. Kal ne aaj tak kisi ka 1 kg bhi kam kiya? Utth saale, 30 min mein Cult."`,
};

function facts(s: AppState, date: string, extra: Record<string, unknown>) {
  const st = s.settings;
  const { protein } = proteinOn(s, date);
  const d = s.daily[date] ?? {};
  const w = latestWeight(s);
  const plan = sessionPlan(s, date);
  const gymDay = gymDecision(s, date).gym;
  const streak = streakDays(s.focus);
  return {
    focusStreakDays: streak,
    focusBestDays: Math.max(s.focus?.best ?? 0, streak),
    urgesBeaten: s.focus?.urges ?? 0,
    nextStreakMilestone: nextMilestone(streak).next,
    myReasons: s.focus?.reasons?.slice(0, 200) || undefined,
    isGymDay: gymDay,
    todaysWorkout: gymDay ? `Day ${plan.day} · ${dayOf(plan.day).title}: ${dayOf(plan.day).exercises.map((e) => e.name.replace(/\s*\(.*?\)/, "")).join(", ")}` : "rest day",
    name: st.name,
    weightKg: w.weight,
    goalKg: st.goalWeight,
    kgToGo: Math.round((w.weight - st.goalWeight) * 10) / 10,
    proteinToday: protein,
    proteinTarget: st.proteinTarget,
    waterL: d.water ?? 0,
    waterTarget: st.waterTarget,
    steps: d.steps ?? 0,
    stepsTarget: st.stepsTarget,
    daysSinceGym: daysSinceGym(s, date),
    gymDaysThisWeek: gymDaysThisWeek(s, date),
    gymPerWeek: st.gymPerWeek,
    cleanDaysInARow: cleanStreak(s, date),
    timeIST: new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()),
    ...extra,
  };
}

const SCHEMA = {
  type: "object",
  properties: { title: { type: "string" }, body: { type: "string" } },
  required: ["title", "body"],
};

export async function aiRewrite(
  slot: string,
  original: { title: string; body: string },
  s: AppState,
  date: string,
  opts: { spice?: number; extra?: Record<string, unknown>; recent?: string[] } = {},
): Promise<{ title: string; body: string; model: string } | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  const focus = slot.startsWith("focus");
  // Focus messages: firm and honest, never a roast about this; shame makes relapses worse.
  const spice = Math.min(focus ? 2 : 3, Math.max(1, Math.round(opts.spice ?? s.settings.aiSpice ?? 2)));
  const recent = opts.recent ?? (await listSent(30).catch(() => [])).map((x) => `${x.title} — ${x.body}`);
  const system = `You write ONE iPhone push notification for Anmol's gym app. He is 139 kg, fighting to reach his goal weight, trains at Cult Rajouri Garden, Delhi.

Tone: ${SPICE[spice]}
Voice: a friend who won't let him off the hook, Hinglish (Roman Hindi + English) like Delhi friends text. Painful to read because it's TRUE, motivating because it ends with a clear action he can do in the next 10 minutes.

Hard rules:
- Title max 45 characters. Body max 150 characters. At most one emoji in total.
- Use at least one REAL number from the facts. Never invent numbers or events.
- Attack the excuse and the habit, never his body, looks or worth. Weight only as progress (e.g. "32 kg to go"), never as an insult. No fat jokes. Nothing about self-harm, starving or punishing himself.
- Only mention exercises from todaysWorkout. Never suggest heavy barbell squats, deadlifts, jumping or running (bad knees, left hip, lower back).
- Must be completely different in wording and angle from the recent notifications listed.
- Keep the notification's job (below). Don't add a different task.${
    focus
      ? `
FOCUS messages (his no-fap / self-control streak) — extra rules:
- It shows on his lock screen: be DISCREET. Never write masturbation, porn, sex, fap, nofap or anything explicit. Say "the urge", "the habit", "the streak", "mind control", "day N".
- Be hard on the excuse ("bas ek baar", "thak gaya hoon") and the setup (phone in bed, alone, bored), never on him. No shame, no disgust, no "dirty". It's a skill he's building.
- Use his streak numbers (focusStreakDays, urgesBeaten, nextStreakMilestone). If myReasons is given, you may echo it.
- Give ONE concrete action for the next 2 minutes (phone outside the room, leave the room, 20 push-ups, cold water, lights on).`
      : ""
  }`;
  const user = `Job: ${PURPOSE[slot] ?? "Gym reminder."}
Original message (same job, use it only as a hint): ${original.title} — ${original.body}
Facts: ${JSON.stringify(facts(s, date, opts.extra ?? {}))}
Recent notifications (don't repeat these):
${recent.slice(0, 30).map((r) => `- ${r}`).join("\n") || "- none"}`;
  try {
    const { text, model } = await ask(system, [{ role: "user", parts: [{ text: user }] }], 14_000, {
      schema: SCHEMA,
      models: FAST_MODELS,
      perModelMs: 7_000,
      temperature: 1.0,
      maxTokens: 300,
    });
    const j = JSON.parse(text) as { title?: string; body?: string };
    const title = (j.title ?? "").replace(/\s+/g, " ").trim();
    const body = (j.body ?? "").replace(/\s+/g, " ").trim();
    if (title.length < 3 || body.length < 10) return null;
    return { title: title.slice(0, 60), body: body.slice(0, 200), model };
  } catch {
    return null;
  }
}
