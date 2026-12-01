import { authorized, unauthorized } from "@/lib/auth";
import { sendToAll } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Send a test notification to every saved phone. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const r = await sendToAll({ title: "Reminders on hai ✅", body: "Ab yahin aayenge breakfast, gym aur din khatam hone ke reminders. Bhaagna mana hai.", url: "/", tag: "test" });
  return Response.json(r);
}
