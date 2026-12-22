import { authorized, unauthorized } from "@/lib/auth";
import { answerOrder, foodOrders, handleSms } from "@/lib/sms";

export const dynamic = "force-dynamic";

/** GET: food orders of the last days (Dashboard). */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  return Response.json(await foodOrders());
}

/**
 * POST /api/sms {"text":"<the SMS>"}  (header x-app-key), from an iPhone Shortcuts "Message" automation.
 * Only food orders are kept, as app, amount and time. {"id","yes"} answers an unsure one.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  if (typeof b?.id === "string" && typeof b?.yes === "boolean") {
    return (await answerOrder(b.id, b.yes)) ? Response.json({ ok: true, ...(await foodOrders()) }) : Response.json({ error: "Ye wala mila nahi" }, { status: 404 });
  }
  const text = typeof b?.text === "string" ? b.text.trim().slice(0, 2000) : "";
  if (!text) return Response.json({ error: "text is missing" }, { status: 400 });
  return Response.json(await handleSms(text));
}
