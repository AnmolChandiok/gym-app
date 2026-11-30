import { authorized, unauthorized } from "@/lib/auth";
import { loadState } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { cleanStreak, daysSinceGym, gymDaysInMonth, gymDaysThisWeek, latestWeight, nextDay, proteinOn } from "@/lib/compute";

export const dynamic = "force-dynamic";

/** Compact numbers for widgets (Phase 2: Scriptable). */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const s = await loadState();
  const today = todayIST();
  const w = latestWeight(s);
  const { protein, kcal } = proteinOn(s, today);
  return Response.json({
    today,
    daysSinceGym: daysSinceGym(s, today),
    nextDay: nextDay(s, today),
    gymDaysThisMonth: gymDaysInMonth(s, today),
    gymDaysThisWeek: gymDaysThisWeek(s, today),
    protein,
    proteinTarget: s.settings.proteinTarget,
    kcal,
    weight: w.weight,
    weightDate: w.date,
    startWeight: s.settings.startWeight,
    goalWeight: s.settings.goalWeight,
    toGo: Math.round((w.weight - s.settings.goalWeight) * 10) / 10,
    cleanStreak: cleanStreak(s, today),
  });
}
