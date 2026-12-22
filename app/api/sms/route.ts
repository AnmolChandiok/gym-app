import { authorized, unauthorized } from "@/lib/auth";
import { handleSms } from "@/lib/sms";

export const dynamic = "force-dynamic";

/**
 * POST /api/sms {"text":"<the SMS>"}  (header x-app-key)
 * From an iPhone Shortcuts "Message" automation. Only paid food orders are kept, as app and amount.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  const text = typeof b?.text === "string" ? b.text.trim().slice(0, 2000) : "";
  if (!text) return Response.json({ error: "text is missing" }, { status: 400 });
  return Response.json(await handleSms(text));
}
