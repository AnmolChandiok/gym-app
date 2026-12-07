import { authorized, unauthorized } from "@/lib/auth";
import { liveGymTracker } from "@/lib/live";
import { pushConfigured } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST → sends the 4-step Blinkit-style gym tracker now (~12 s between updates). */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  if (!pushConfigured) return Response.json({ error: "Push isn't set up on the server" }, { status: 503 });
  return Response.json({ steps: await liveGymTracker() });
}
