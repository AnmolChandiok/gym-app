import { authorized, unauthorized } from "@/lib/auth";
import { sendToAll } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Send a test notification to every saved phone. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const r = await sendToAll({ title: "Reminders are on ✅", body: "You'll get breakfast, gym and end-of-day nudges here.", url: "/", tag: "test" });
  return Response.json(r);
}
