import { authorized, unauthorized } from "@/lib/auth";
import { barkConfigured, sendBark } from "@/lib/bark";

export const dynamic = "force-dynamic";

/** POST: one test alert through Bark, so he can hear his sound. */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  if (!barkConfigured()) return Response.json({ ok: false, error: "BARK_KEY isn't set in Vercel yet" }, { status: 400 });
  const ok = await sendBark({ title: "Bark on hai 🔔", body: "Ab gym ke alerts isi awaaz mein aayenge. Narkanda yaad hai.", url: "/?go=narkanda", tag: "bark-test" });
  return Response.json({ ok, sound: process.env.BARK_SOUND || "Bark default" });
}
