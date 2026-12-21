import { authorized, unauthorized } from "@/lib/auth";
import { hupdate } from "@/lib/db";
import { DATE_RE, todayIST } from "@/lib/dates";
import type { DailyLog } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * For an iPhone Shortcuts automation that sends Health data.
 * POST /api/health  {"steps": 8421, "sleepHours": 7.2, "bedTime": "22:50", "date": "2026-11-30"}
 * Every field is optional. date defaults to today (India time).
 * Numbers may also be sent as text — Shortcuts often does that.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON" }, { status: 400 });
  }
  const date = typeof body.date === "string" && DATE_RE.test(body.date) ? body.date : todayIST();
  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const steps = num(body.steps);
  const sleep = num(body.sleepHours);
  const bed = typeof body.bedTime === "string" && /^\d{1,2}:\d{2}$/.test(body.bedTime) ? body.bedTime : null;
  const next = await hupdate<DailyLog>("daily", date, (cur) => {
    const n: DailyLog = { ...cur };
    if (steps !== undefined) n.steps = Math.round(steps);
    if (sleep !== undefined) n.sleepHours = Math.round(sleep * 10) / 10;
    if (bed) {
      n.bedTime = bed.padStart(5, "0");
      const [h, m] = n.bedTime.split(":").map(Number);
      const mins = h * 60 + m;
      // In bed between 6 PM and 11 PM counts as "by 11".
      n.bedBy11 = mins >= 18 * 60 && mins <= 23 * 60;
    }
    return n;
  });
  return Response.json({
    ok: true,
    date,
    saved: next,
    message: `Saved ✅ ${next.steps ?? 0} steps${next.sleepHours ? `, ${next.sleepHours} h sleep` : ""}`,
  });
}
