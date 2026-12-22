import { authorized, unauthorized } from "@/lib/auth";
import { sendToAll } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Send a custom notification to every saved phone right now. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  const title = typeof b?.title === "string" ? b.title.trim().slice(0, 60) : "";
  const body = typeof b?.body === "string" ? b.body.trim().slice(0, 200) : "";
  if (!title || !body) return Response.json({ error: "Add a title and a message" }, { status: 400 });
  // Only paths inside the app ("//other.site" or "/\\other.site" would open another site).
  const url = typeof b?.url === "string" && /^\/(?![\/\\])/.test(b.url) ? b.url : "/";
  return Response.json(await sendToAll({ title, body, url, tag: "custom" }));
}
