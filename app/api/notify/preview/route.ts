import { authorized, unauthorized } from "@/lib/auth";
import { loadState } from "@/lib/db";
import { addDays, DATE_RE, todayIST } from "@/lib/dates";
import { planNotifications } from "@/lib/notify";

export const dynamic = "force-dynamic";

/** Today's planned notifications (or ?date=YYYY-MM-DD), with live numbers. */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const s = await loadState();
  const q = new URL(req.url).searchParams.get("date");
  const date = q && DATE_RE.test(q) ? q : todayIST();
  return Response.json({
    date,
    tomorrow: addDays(date, 1),
    essentialsOnly: s.settings.essentialsOnly,
    notifications: planNotifications(s, date, { essentialsOnly: s.settings.essentialsOnly }),
  });
}
