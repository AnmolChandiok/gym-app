import { authorized, unauthorized } from "@/lib/auth";
import { liveGymTracker } from "@/lib/live";
import { pushConfigured } from "@/lib/push";
import { pushwardKey } from "@/lib/pushward";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST → the 4-step Blinkit-style gym tracker now (~12 s between updates): a real Live Activity with PushWard, else notifications. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  if (!pushConfigured && !(await pushwardKey())) return Response.json({ error: "Push isn't set up on the server" }, { status: 503 });
  return Response.json({ steps: await liveGymTracker() });
}
