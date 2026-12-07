import { authorized, unauthorized } from "@/lib/auth";
import { kvDel, kvGet, kvSet } from "@/lib/db";
import { ask } from "@/lib/coach/gemini";
import { backupKey, forgetBackupKey, SECRETS_KEY } from "@/lib/coach/backup";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET → is the backup AI set up (never returns the key). */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const stored = await kvGet<{ groq?: string }>(SECRETS_KEY).catch(() => null);
  return Response.json({ set: !!(await backupKey()), source: process.env.GROQ_API_KEY ? "vercel" : stored?.groq ? "dashboard" : null, gemini: !!process.env.GEMINI_API_KEY });
}

/**
 * POST {"key": "gsk_…"}  save the Groq key (checked first)
 * POST {"test": true}    ask the backup AI something small and time it
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => ({}));
  if (typeof b.key === "string") {
    const key = b.key.trim();
    if (!/^[\w-]{20,200}$/.test(key)) return Response.json({ error: "That doesn't look like an API key." }, { status: 400 });
    const r = await fetch(`${process.env.BACKUP_BASE_URL || "https://api.groq.com/openai/v1"}/models`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r || r.status === 401) return Response.json({ error: "Groq didn't accept that key. Copy it again from console.groq.com/keys." }, { status: 400 });
    await kvSet(SECRETS_KEY, { ...((await kvGet<Record<string, string>>(SECRETS_KEY)) ?? {}), groq: key });
    forgetBackupKey();
    return Response.json({ ok: true });
  }
  if (b.test) {
    const t0 = Date.now();
    try {
      const { text, model } = await ask("Reply in one short Hinglish line, like a gym buddy.", [{ role: "user", parts: [{ text: "Aaj gym jaun ya nahi?" }] }], 20_000, {
        only: "backup",
        maxTokens: 120,
      });
      return Response.json({ ok: true, model, ms: Date.now() - t0, reply: text.slice(0, 200) });
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 502 });
    }
  }
  return Response.json({ error: "Nothing to do" }, { status: 400 });
}

/** DELETE → remove the key saved from the dashboard. */
export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();
  const s = (await kvGet<Record<string, string>>(SECRETS_KEY)) ?? {};
  delete s.groq;
  if (Object.keys(s).length) await kvSet(SECRETS_KEY, s);
  else await kvDel(SECRETS_KEY);
  forgetBackupKey();
  return Response.json({ ok: true });
}
