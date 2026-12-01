import { authorized, unauthorized } from "@/lib/auth";
import { getFocus, hget, hset, loadState, saveFocus, setGym } from "@/lib/db";
import { addDays, todayIST } from "@/lib/dates";
import { QUICK_FOODS } from "@/lib/foods";
import { streakDays } from "@/lib/focus";
import type { DailyLog, FoodEntry } from "@/lib/types";

export const dynamic = "force-dynamic";

const FOODS: Record<string, string> = { whey: "Whey scoop", eggs: "3 eggs", paneer: "Paneer 100 g", soya: "Soya chunks 50 g", dahi: "Dahi 200 g" };

/**
 * One-tap actions from the Home Screen widget (Scriptable runs the script with ?action=…).
 * POST {"action": "water" | "whey" | "eggs" | "paneer" | "soya" | "dahi" | "checkin" | "urge" | "clean"}
 * → {"ok": true, "message": "…"}  (the message is shown as the ✓ confirmation)
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const action = String(b?.action ?? "");
  const today = todayIST();
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());

  if (action === "water") {
    const s = await loadState();
    const d: DailyLog = { ...(s.daily[today] ?? {}) };
    d.water = Math.round(((d.water ?? 0) + 0.5) * 10) / 10;
    await hset("daily", today, d);
    return Response.json({ ok: true, message: `+0.5 L paani · aaj ${d.water}/${s.settings.waterTarget} L ho gaya` });
  }
  if (action in FOODS) {
    const q = QUICK_FOODS.find((f) => f.name === FOODS[action]);
    if (!q) return Response.json({ error: "Unknown food" }, { status: 400 });
    const food = ((await hget<FoodEntry[]>("food", today)) ?? []).concat({ id: Math.random().toString(36).slice(2, 10), name: q.name, protein: q.protein, kcal: q.kcal, t: clock });
    await hset("food", today, food);
    const s = await loadState();
    const p = Math.round(food.reduce((a, f) => a + f.protein, 0));
    return Response.json({ ok: true, message: `+${q.protein} g ${q.label} · protein ${p}/${s.settings.proteinTarget} g ho gaya` });
  }
  if (action === "checkin") {
    await setGym(today, true);
    return Response.json({ ok: true, message: "Gym day log ho gaya 💪 Shabash." });
  }
  if (action === "clean") {
    const s = await loadState();
    await hset("daily", today, { ...(s.daily[today] ?? {}), clean: true, cheat: false });
    return Response.json({ ok: true, message: "Aaj ka din clean mark ho gaya ✓" });
  }
  if (action === "urge") {
    const f = await getFocus();
    f.urges = (f.urges ?? 0) + 1;
    const on = { ...(f.urgesOn ?? {}), [today]: (f.urgesOn?.[today] ?? 0) + 1 };
    const cutoff = addDays(today, -60);
    f.urgesOn = Object.fromEntries(Object.entries(on).filter(([d]) => d >= cutoff));
    f.best = Math.max(f.best ?? 0, streakDays(f));
    await saveFocus(f);
    return Response.json({ ok: true, message: `Urge haraya 💪 Day ${streakDays(f)} · ab tak ${f.urges} baar jeeta` });
  }
  return Response.json({ error: "Unknown action" }, { status: 400 });
}
