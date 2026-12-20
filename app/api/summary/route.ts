import { authorized, unauthorized } from "@/lib/auth";
import { getPresence, loadState } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import {
  cleanStreak,
  daysSinceGym,
  gymDates,
  gymDaysInMonth,
  gymDaysThisWeek,
  latestWeight,
  proteinOn,
  sessionPlan,
  weekStreak,
} from "@/lib/compute";
import { dailyPlan, gymDecision, timeLabel, upNext } from "@/lib/plan";
import { dayOf } from "@/lib/program";
import { goalView, upcoming } from "@/lib/upcoming";
import { DWELL_MIN } from "@/lib/types";
import { addDays, weekStart } from "@/lib/dates";
import { nextMilestone, streakDays } from "@/lib/focus";
import { narkandaView } from "@/lib/narkanda";
import { kvGet } from "@/lib/db";
import { gateState, opensToday } from "@/lib/gate";
import { widgetLines } from "@/lib/widget-lines";

export const dynamic = "force-dynamic";

/** Everything the Home Screen / Lock Screen widgets show, in one small response. */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const s = await loadState();
  const st = s.settings;
  const today = todayIST();
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [h, m] = t.split(":").map(Number);
  const now = h * 60 + m;

  const w = latestWeight(s);
  const { protein, kcal } = proteinOn(s, today);
  const daily = s.daily[today] ?? {};
  const plan = sessionPlan(s, today);
  const gd = gymDecision(s, today);
  const items = dailyPlan(s, today, now);
  const next = upNext(items);
  const goal = goalView(s, today);
  const nextGym = upcoming(s, today).find((u) => u.title.startsWith("Gym"));
  const p = await getPresence();
  const cravingsToday = (await kvGet<number>(`gym:cravings:${today}`).catch(() => null)) ?? 0;
  const gateHitsToday = (await kvGet<number>(`gym:gate:${today}`).catch(() => null)) ?? 0;
  const [gate, opens, lines] = await Promise.all([gateState(s), opensToday(today), widgetLines(s)]);
  const narkLine = await kvGet<{ title: string; body: string; at: number }>("gym:narkanda:line").catch(() => null);
  const stayed = p.arrivedAt ? (Date.now() - p.arrivedAt) / 60000 : 0;

  return Response.json({
    today,
    time: t,
    // gym
    gymToday: gymDates(s).includes(today),
    gymDayToday: gd.gym,
    daysSinceGym: daysSinceGym(s, today),
    nextDay: plan.day,
    nextDayTitle: dayOf(plan.day).title,
    mode: plan.mode,
    nextGym: nextGym ? { date: nextGym.date, title: nextGym.title } : null,
    gymDaysThisWeek: gymDaysThisWeek(s, today),
    gymPerWeek: st.gymPerWeek,
    gymDaysThisMonth: gymDaysInMonth(s, today),
    streakWeeks: weekStreak(s, today, st.gymPerWeek),
    atGym: !!p.arrivedAt && p.loggedFor !== today,
    atGymMinutesLeft: p.arrivedAt && p.loggedFor !== today ? Math.max(0, Math.ceil(DWELL_MIN - stayed)) : null,
    // today
    protein,
    proteinTarget: st.proteinTarget,
    kcal,
    kcalTarget: st.kcalTarget,
    water: daily.water ?? 0,
    waterTarget: st.waterTarget,
    steps: daily.steps ?? 0,
    stepsTarget: st.stepsTarget,
    todo: next ? { title: next.title, detail: next.detail, time: timeLabel(next.time), now: next.status === "now" } : null,
    todoDone: items.filter((i) => i.status === "done").length,
    todoTotal: items.length,
    // weight
    weight: w.weight,
    weightDate: w.date,
    startWeight: st.startWeight,
    goalWeight: st.goalWeight,
    toGo: Math.round((w.weight - st.goalWeight) * 10) / 10,
    goalPct: Math.round(Math.max(0, Math.min(1, (st.startWeight - w.weight) / (st.startWeight - st.goalWeight))) * 100),
    pacePerWeek: goal.pacePerWeek === null ? null : Math.round(goal.pacePerWeek * 100) / 100,
    cleanStreak: cleanStreak(s, today),
    // ---- widget v2 ----
    // This week Mon..Sun: "gym" went, "rest" planned rest/missed, "today", "future".
    week: Array.from({ length: 7 }, (_, i) => {
      const d = addDays(weekStart(today), i);
      return { d: "MTWTFSS"[i], gym: gymDates(s).includes(d), today: d === today, future: d > today };
    }),
    food: (s.food[today] ?? []).slice(-4).reverse().map((f) => ({ name: f.name, protein: f.protein })),
    eating: daily.cheat ? "cheat" : daily.clean === true ? "clean" : daily.clean === false ? "off" : null,
    sleepHours: daily.sleepHours ?? null,
    // ---- Narkanda (17 Dec 2027) + 110 kg by July 2027 ----
    narkanda: { ...narkandaView(s, today), line: narkLine, eatingOut: daily.clean === false },
    cravingsToday,
    gateHitsToday,
    gate,
    opens,
    lines,
    focus: s.settings.focusOn
      ? {
          days: streakDays(s.focus),
          best: Math.max(s.focus?.best ?? 0, streakDays(s.focus)),
          urges: s.focus?.urges ?? 0,
          next: nextMilestone(streakDays(s.focus)).next,
          progress: Math.round(nextMilestone(streakDays(s.focus)).progress * 100) / 100,
          atHome: !!s.home?.atHome,
        }
      : null,
  }, { headers: { "cache-control": "no-store, max-age=0" } });
}
