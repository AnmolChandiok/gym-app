import { authorized, unauthorized } from "@/lib/auth";
import { loadState, setGym } from "@/lib/db";
import { DATE_RE, todayIST } from "@/lib/dates";
import { gymDaysInMonth, nextDay } from "@/lib/compute";

export const dynamic = "force-dynamic";

/**
 * Check-in endpoint for the iPhone Shortcuts "arrive at Cult" automation.
 * POST /api/gym  (header x-app-key: <key>)  → marks today (India time) as a gym day.
 * Optional JSON body {"date":"2026-11-30"} to mark another day.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  let date = todayIST();
  try {
    const body = await req.json();
    if (typeof body?.date === "string" && DATE_RE.test(body.date)) date = body.date;
  } catch {
    // no body — today
  }
  await setGym(date, true);
  const s = await loadState();
  const month = gymDaysInMonth(s, date);
  return Response.json({
    ok: true,
    date,
    gymDaysThisMonth: month,
    today: nextDay(s, date),
    message: `Gym day ✅ — ${month} this month. Today: Day ${nextDay(s, date)} 💪`,
  });
}
