import { daysSinceGym, gymDates, proteinOn, sessionPlan } from "./compute";
import { isMonday } from "./dates";
import { foodsToClose, gymDecision } from "./plan";
import { PROGRAM } from "./program";
import type { AppState } from "./types";

export interface Reminder {
  id: string;
  title: string;
  body: string;
  url: string;
}

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * Reminders due at `now` (minutes after midnight, India time) on `date`.
 * Each has a start time and stays due for 90 minutes, so a scheduler that runs
 * every 15 minutes (with up to 15 minutes' delay) still catches it once.
 * Reminders whose job is already done are skipped.
 */
export function dueReminders(s: AppState, date: string, now: number): Reminder[] {
  const st = s.settings;
  const out: { at: number; r: Reminder }[] = [];
  const add = (at: number, r: Reminder) => out.push({ at, r });
  const { protein } = proteinOn(s, date);
  const daily = s.daily[date] ?? {};

  if (isMonday(date) && !s.weigh[date]) {
    add(mins("07:00"), { id: "weigh", title: "Monday weigh-in ⚖️", body: "Before food or water. Weight and waist take 30 seconds.", url: "/?go=weigh" });
  }

  if (protein < 40) {
    const fix = foodsToClose(40 - protein);
    add(mins("07:30"), {
      id: "breakfast",
      title: "Breakfast protein: 40 g",
      body: `Try ${fix.map((f) => f.name.toLowerCase()).join(" + ")} (${fix.reduce((a, f) => a + f.protein, 0)} g).`,
      url: "/?go=food",
    });
  }

  const since = daysSinceGym(s, date);
  if (since !== null && since >= 4 && !gymDates(s).includes(date)) {
    add(mins("10:00"), {
      id: "gap",
      title: `${since} days without the gym`,
      body: "Don't let the gap grow. Even a 30-minute restart session counts.",
      url: "/",
    });
  }

  const gd = gymDecision(s, date);
  if (gd.gym && !gymDates(s).includes(date)) {
    const plan = sessionPlan(s, date);
    add(mins(st.gymTime) - 30, {
      id: "gym",
      title: `Day ${plan.day} today 💪`,
      body: `${PROGRAM[plan.day].title} · ${plan.sets} sets each. ${gd.why}.`,
      url: "/?go=workout",
    });
  }

  if (typeof daily.clean !== "boolean" && !daily.cheat) {
    add(mins("22:30"), {
      id: "close",
      title: "Close the day",
      body: `${protein}/${st.proteinTarget} g protein logged. Add anything missing, then mark the day clean or not.`,
      url: "/?go=close",
    });
  }

  return out.filter(({ at }) => now >= at && now < at + 90).map(({ r }) => r);
}
