import { authorized, unauthorized } from "@/lib/auth";
import { ask, CoachError } from "@/lib/coach/gemini";
import { backupKey, transcribeBackup } from "@/lib/coach/backup";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SYSTEM = `You transcribe short voice notes for a gym app. The speaker is Indian and mixes Hindi and English (Hinglish).
Write exactly what was said, in Roman script (Hinglish) if they spoke Hindi or Hinglish, English if they spoke English. Keep gym and food words in English (protein, sets, reps, paneer, whey).
Output ONLY the transcript, no quotes, no notes. If there is no speech, output nothing.`;

/** POST {"audio": "data:audio/...;base64,..."} -> {"text"} */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  const m = typeof b?.audio === "string" ? /^data:(audio\/[\w.+-]+)(?:;[^,]*)?;base64,(.+)$/.exec(b.audio) : null;
  if (!m) return Response.json({ error: "Send audio" }, { status: 400 });
  if (m[2].length > 6_000_000) return Response.json({ error: "Recording too long (keep it under a minute)" }, { status: 413 });
  try {
    const { text } = await ask(
      SYSTEM,
      [{ role: "user", parts: [{ inline_data: { mime_type: m[1], data: m[2] } }, { text: "Transcribe this voice note." }] }],
      25_000,
      { only: "gemini" },
    );
    return Response.json({ text: text.replace(/^["“]|["”]$/g, "").trim() });
  } catch (e) {
    // Gemini couldn't: Whisper on the backup AI writes it out, then it's put into Roman Hinglish.
    if (await backupKey()) {
      try {
        const raw = await transcribeBackup(m[1], m[2]);
        if (!raw) return Response.json({ text: "" });
        const { text } = await ask(
          "Rewrite this voice-note transcript in Roman script Hinglish exactly as said (Hindi words in Latin letters, English words unchanged, gym/food words in English). Output ONLY the transcript.",
          [{ role: "user", parts: [{ text: raw }] }],
          15_000,
          { only: "backup", temperature: 0.2, maxTokens: 400 },
        ).catch(() => ({ text: raw }));
        return Response.json({ text: text.replace(/^["“]|["”]$/g, "").trim() });
      } catch {}
    }
    const err = e instanceof CoachError ? e : new CoachError("Couldn't understand the recording. Try again.", 502);
    return Response.json({ error: err.message }, { status: err.status });
  }
}
