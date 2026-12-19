import "server-only";
import { cleanStreak, daysSinceGym, gymDates, gymDaysThisWeek, latestWeight, proteinOn, sessionPlan } from "./compute";
import { gymDecision } from "./plan";
import { dayOf } from "./program";
import { nextMilestone, streakDays } from "./focus";
import { listSent } from "./db";
import { ask, FAST_MODELS } from "./coach/gemini";
import type { AppState } from "./types";
import { deepFacts } from "./deep-facts";
import { NARKANDA, narkandaView } from "./narkanda";

/**
 * Gemini rewrites a notification at send time: same job, today's real numbers, a fresh angle
 * every time. Brutally honest about the excuse, then a clear push to act. If Gemini is slow or
 * down, the original message is sent instead (this returns null).
 */

const PURPOSE: Record<string, string> = {
  aiNark:
    "NARKANDA PUSH (one of 10 a day). His goal: climb the 3 km snowy Narkanda track to the top on 17 Dec 2027, the track that beat him last time. Two targets on the way: 110 kg by end of July 2027, 80 kg final. Make him feel the climb and the countdown, then one action for the next 10 minutes that fits the time of day (morning: gym; 5:30-7:30 PM: the hunger window when he leaves office and wants outside food; late: kitchen closed, sleep).",
  aiGymAM:
    "MORNING GYM PUSH (between 4 and 8 AM). Get him out of bed and into the gym, or make him lock in today's session right now. He reads this half-asleep: it must jolt him awake.",
  aiGymPM:
    "EVENING GYM PUSH (between 6 and 8 PM): the after-work excuse window, where his sessions usually die. Get him into the gym NOW, tonight, with today's workout.",
  aiMid:
    "MIDDAY CHECK-IN: read ALL his data and pick the ONE thing that hurts his goal most right now (skipped gym days, protein gap, steps, water, weight not moving, sleep, the weekday he always skips). Hit that one thing with his own numbers and tell him the fix for today.",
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

function narkFacts(s: AppState, date: string) {
  const v = narkandaView(s, date);
  return {
    narkandaDate: v.date,
    narkandaDaysLeft: v.daysLeft,
    narkandaTrackKm: NARKANDA.trackKm,
    narkandaMoment: NARKANDA.moment,
    narkandaReasons: NARKANDA.reasons,
    startKg: v.startKg,
    kgLost: v.kgLost,
    finalKg: v.finalKg,
    kgLeftToFinal: v.kgLeftFinal,
    milestoneKg: v.milestone.kg,
    milestoneDate: v.milestone.date,
    milestoneDaysLeft: v.milestone.daysLeft,
    milestoneKgLeft: v.milestone.kgLeft,
    yearGoalKg: v.year.kg,
    yearGoalKgLeft: v.year.kgLeft,
    yearGoalNote: `30 kg more by ${v.year.date} (from ${v.year.fromKg} kg). His words: "16-17 kg gaya, comfortable nahi hona, 30 aur."`,
    milestoneNeededPerWeek: v.milestone.neededPerWeek,
    wentToGymToday: gymDates(s).includes(date),
  };
}

const SCHEMA = {
  type: "object",
  properties: { title: { type: "string" }, body: { type: "string" } },
  required: ["title", "body"],
};

/**
 * Gemini copies patterns it sees in the recent list ("… aur 33 kg to go saale? 🤡" every time).
 * Anything used twice or more lately is banned outright for the next message.
 */
function bannedLine(recent: string[]): string {
  const last = recent.slice(0, 8).map((r) => r.toLowerCase());
  const count = (re: RegExp) => last.filter((r) => re.test(r)).length;
  const bans: string[] = [];
  if (count(/kg to go/) >= 2) bans.push('the phrase "kg to go" (say the weight goal another way, or use a different fact)');
  if (count(/🤡/) >= 2) bans.push("the 🤡 emoji");
  if (count(/saale/) >= 2) bans.push('the word "saale"');
  if (count(/\baur\b.*\?$|\baur\b[^—]*\?\s*—/) >= 2) bans.push('the title shape "X aur Y?"');
  const titles = recent.slice(0, 8).map((r) => r.split(" — ")[0]);
  const openers = titles.map((t) => t.split(/\s+/).slice(0, 2).join(" ").toLowerCase());
  const seen = openers.filter((o, i) => o && openers.indexOf(o) !== i);
  if (seen.length) bans.push(`starting the title with: ${[...new Set(seen)].map((o) => `"${o}"`).join(", ")}`);
  return bans.length
    ? `\nBANNED this time because they were overused lately: ${bans.join("; ")}. Write a title with a completely different structure: e.g. a question, a command, a one-word punch, or a fact stated flat.`
    : "";
}

export async function aiRewrite(
  slot: string,
  original: { title: string; body: string },
  s: AppState,
  date: string,
  opts: { spice?: number; extra?: Record<string, unknown>; recent?: string[]; id?: string } = {},
): Promise<{ title: string; body: string; model: string } | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  const focus = slot.startsWith("focus");
  const personal = slot.startsWith("ai"); // AI-only pushes: written from scratch, from all his data
  // Focus messages: firm and honest, never a roast about this; shame makes relapses worse.
  // AI gym pushes are always savage (he asked for it to hurt); focus stays firm, never a roast.
  const spice = personal && slot !== "aiMid" ? 3 : Math.min(focus ? 2 : 3, Math.max(1, Math.round(opts.spice ?? s.settings.aiSpice ?? 2)));
  const recent = opts.recent ?? (await listSent(30).catch(() => [])).map((x) => `${x.title} — ${x.body}`);
  const nark = slot === "aiNark";
  const system = `You write ONE iPhone push notification for Anmol's gym app. He weighs ${latestWeight(s).weight} kg (started at ${NARKANDA.startKg} kg), fighting to reach his goal weight, trains at Cult Rajouri Garden, Delhi.

Tone: ${SPICE[spice]}
Language: ALWAYS HINGLISH — Hindi in Roman letters mixed with English, the way Delhi friends text. Never pure English, never Devanagari, even if the original or the facts are in English.
Voice: a friend who won't let him off the hook. Painful to read because it's TRUE, motivating because it ends with a clear action he can do in the next 10 minutes.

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
  }${
    nark
      ? `
NARKANDA PUSH — extra rules:
- Use narkandaDaysLeft or milestoneDaysLeft, and at least one weight number (kgLost, milestoneKgLeft, kgLeftToFinal, milestoneNeededPerWeek). Real numbers only.
- The track moment (narkandaMoment) and his reasons (narkandaReasons) are fuel: turn them into "prove it on the track", never into mocking him. The stranger laughed; the answer is the climb.
- No gaali, no swearing and no slurs in Narkanda pushes, even though the tone above allows mild swearing. Hard, not abusive.
- His girlfriend only as part of the trip he wants to redo, never as a threat of losing her.
- If wentToGymToday is true, don't push the gym: push food, protein, water, steps or sleep for the July target instead.`
      : ""
  }${
    personal && !nark
      ? `
PERSONAL PUSH — extra rules:
- Write it from scratch. It must only make sense for Anmol today: use 2+ specific facts from his data (e.g. days since gym, gym days in the last 14, the weekday he usually skips, kg lost vs needed pace, weeks left to his goal date, protein hit 3/7 days).
- Brutal and honest: hold up the gap between what he says he wants (goalWeightKg by goalDate) and what his numbers show he's doing. Make him feel that gap. Then one line that makes him move in the next 10 minutes.
- If wentToGymToday is true, don't push the gym; push the next weakest number instead.
- If it's a rest day (isGymDay false) and he's behind his weekly target, push him to go anyway; if he's on target, push steps/protein instead.
- If personalFuel is given, it's what drives or hurts him in his own words: use it, sharply.
- Don't open with "N din se gym gayab" unless the angle is about gym days; lead with the given angle.
- If gaaliAllowed is true, he has asked for it: strong Hindi gaali is fine (e.g. "bhen ke laude", "saale", "chutiyapa band kar") aimed at the excuse and the laziness. Max one or two per message so the point still lands. Never as the first words of the title or body, and leave it out of about half the messages so it still hits when it comes.
- His fears (Mummy's dreams, losing the girl, kids and marriage, ending up alone) can be used hard, but as stakes for TODAY'S choice, never as a prediction of doom. Never say he'll die, never anything about death or hurting himself.`
      : ""
  }`;
  // Each personal push leads with a different angle, so they don't all say "N days since gym".
  let angle = "";
  if (nark) {
    const v = narkandaView(s, date);
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(new Date()));
    const angles = [
      `the countdown: ${v.daysLeft} days to Narkanda (17 Dec 2027) and what each wasted day costs on that track`,
      `the track moment: ${NARKANDA.moment}`,
      `the July target: ${v.milestone.kgLeft} kg left to ${v.milestone.kg} kg in ${v.milestone.daysLeft} days${v.milestone.neededPerWeek ? ` (${v.milestone.neededPerWeek} kg a week)` : ""}`,
      `the distance already covered: ${v.kgLost} kg gone since ${v.startKg} kg, ${v.kgLeftFinal} kg left to ${v.finalKg}`,
      ...NARKANDA.reasons.map((x) => `his own reason: "${x}"`),
    ];
    let h = 0;
    for (const c of `${date}:${opts.id ?? slot}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const pick = angles[h % angles.length];
    angle = hour >= 17 && hour < 20 ? `the 6 PM hunger: he leaves office hungry, wants outside food, then eats, sleeps and skips everything; plus ${pick}` : pick;
  } else if (personal) {
    const f = deepFacts(s, date);
    const angles = [
      f.usuallySkips && `the weekday he keeps skipping: ${f.usuallySkips}`,
      typeof f.actualPaceKgPerWeek === "number" && `his pace (${f.actualPaceKgPerWeek} kg/week) vs the pace he needs (−${f.neededPaceKgPerWeek} kg/week) to hit ${f.goalWeightKg} kg by ${f.goalDate}; at this pace: ${f.atThisPaceWeeksToGoal} weeks`,
      `gym days: only ${f.gymDaysLast14} in the last 14 days and ${f.gymDaysLast30} in 30, target is ${f.gymTargetPerWeek} a week`,
      `the weeks left (${f.weeksLeftToGoalDate}) vs the ${f.kgToGo} kg still to go`,
      `today's exact workout (${f.todaysWorkout}) and how short it is compared with a whole day of excuses`,
      `protein: target hit ${f.proteinTargetHitLast7Days} days this week`,
      typeof f.avgSleepLast7 === "number" && f.avgSleepLast7 < 7 && `sleep: ${f.avgSleepLast7} h average, and how that feeds the excuse`,
      // Each sentence he wrote is its own angle: Mummy, girlfriend, shaadi/bachche, his 6 good months…
      ...(f.personalFuel ?? "")
        .split(/(?<=[.!?])\s+/)
        .map((x) => x.trim())
        .filter((x) => x.length > 12 && !/^gaali/i.test(x))
        .map((x) => `his own words: "${x}"`),
    ].filter(Boolean) as string[];
    let h = 0;
    for (const c of `${date}:${opts.id ?? slot}:${Date.now() >> 22}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    angle = angles[h % angles.length];
  }
  const user = `Job: ${PURPOSE[slot] ?? "Gym reminder."}${angle ? `\nLead with this angle (and back it with one more fact): ${angle}` : ""}
${personal ? "" : `Original message (same job, use it only as a hint): ${original.title} — ${original.body}\n`}Facts: ${JSON.stringify(personal ? { ...deepFacts(s, date), ...facts(s, date, opts.extra ?? {}), timeIST: facts(s, date, {}).timeIST, personalFuel: angle.startsWith("his own words") ? angle.slice(15) : undefined, gaaliAllowed: !nark && /gaali/i.test(s.settings.aiPersonal ?? ""), ...(nark ? narkFacts(s, date) : {}) } : facts(s, date, opts.extra ?? {}))}
Recent notifications (don't repeat these):
${recent.slice(0, 30).map((r) => `- ${r}`).join("\n") || "- none"}${bannedLine(recent)}`;
  try {
    const write = (extra = "") =>
      ask(system + extra, [{ role: "user", parts: [{ text: user }] }], 14_000, {
        schema: SCHEMA,
        models: FAST_MODELS,
        perModelMs: 7_000,
        backupAfterMs: 4_000,
        temperature: 1.0,
        maxTokens: 300,
      });
    const parse = (raw: string) => {
      const j = JSON.parse(raw) as { title?: string; body?: string };
      return { title: (j.title ?? "").replace(/\s+/g, " ").trim(), body: (j.body ?? "").replace(/\s+/g, " ").trim() };
    };
    const DEVANAGARI = /[ऀ-ॿ]/;
    let { text, model } = await write();
    let m = parse(text);
    // Hindi script sneaked in: ask once more; if it still does, drop those characters.
    if (DEVANAGARI.test(m.title + m.body)) {
      ({ text, model } = await write("\n- Your last try used Devanagari letters. Use ONLY Latin letters (Roman Hinglish)."));
      m = parse(text);
      m = { title: m.title.replace(/[ऀ-ॿ]+/g, "").trim(), body: m.body.replace(/[ऀ-ॿ]+/g, "").trim() };
    }
    if (m.title.length < 3 || m.body.length < 10) return null;
    return { title: m.title.slice(0, 60), body: m.body.slice(0, 200), model };
  } catch {
    return null;
  }
}
