import { authorized, mailKey, unauthorized } from "@/lib/auth";
import { SCRIPT_MANIFEST, mailScript } from "@/lib/mail-script";
import { handleMails, type SentMail } from "@/lib/sms";

export const dynamic = "force-dynamic";

/** GET: the Google script with this site's address and mail key filled in (Dashboard → Email check). */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const origin = process.env.APP_HOST ? `https://${process.env.APP_HOST}` : new URL(req.url).origin;
  return Response.json({ script: mailScript(`${origin}/api/mail`, mailKey()), manifest: SCRIPT_MANIFEST });
}

/**
 * POST /api/mail {"mails":[{id, at, from, subject, text}]}, from the Google script every 5 minutes
 * (an empty list too, so the app knows it is alive). Mail text is read and thrown away.
 */
export async function POST(req: Request) {
  if (!authorized(req, { mail: true })) return unauthorized();
  const b = await req.json().catch(() => null);
  if (!Array.isArray(b?.mails)) return Response.json({ error: "mails is missing" }, { status: 400 });
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const mails: SentMail[] = b.mails.slice(0, 20).flatMap((m: Record<string, unknown> | null) => {
    const id = str(m?.id, 64);
    return id && Number.isFinite(m?.at) ? [{ id, at: Number(m?.at), from: str(m?.from, 300), subject: str(m?.subject, 300), text: str(m?.text, 12_000) }] : [];
  });
  return Response.json(await handleMails(mails));
}
