import { authorized, unauthorized } from "@/lib/auth";
import { listPlan, loadState } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { ask, CoachError, models, type Turn } from "@/lib/coach/gemini";
import { systemPrompt, videoContext } from "@/lib/coach/prompt";
import { searchVideos } from "@/lib/coach/search";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET: is the coach set up, and with which models. */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  return Response.json({ ready: !!process.env.GEMINI_API_KEY, models: models() });
}

interface Msg {
  role: "user" | "coach";
  text: string;
  image?: string; // data URL, only on the latest message
}

/**
 * POST {"messages":[{role:"user"|"coach", text, image?}]} → {"reply","model","sources":[{id,title}]}
 * The last message is the question. Only the last ~12 turns are sent.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  const msgs: Msg[] = Array.isArray(b?.messages) ? b.messages : [];
  const last = msgs.at(-1);
  if (!last || last.role !== "user" || typeof last.text !== "string" || (!last.text.trim() && !last.image))
    return Response.json({ error: "Send a question" }, { status: 400 });
  if (last.text.length > 4000 || (last.image && last.image.length > 2_500_000))
    return Response.json({ error: "Message or photo too large" }, { status: 413 });

  const today = todayIST();
  const [state, plan] = await Promise.all([loadState(), listPlan()]);

  // Find his videos on what's being asked (this question plus the previous one for follow-ups).
  const prevUser = msgs.slice(0, -1).filter((m) => m.role === "user").at(-1)?.text ?? "";
  let vids = searchVideos(last.text, 3);
  if (vids.length < 2 && prevUser) vids = [...vids, ...searchVideos(prevUser, 2).filter((v) => !vids.some((x) => x.id === v.id))].slice(0, 3);
  const system = systemPrompt(state, today, plan) + (vids.length ? `\n\n---\n\n${videoContext(vids)}` : "");

  const contents: Turn[] = msgs.slice(-12).map((m, i, arr) => {
    const parts: Turn["parts"] = [];
    const isLast = i === arr.length - 1;
    if (isLast && m.image) {
      const match = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(m.image);
      if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
    }
    parts.push({ text: (m.text || (m.image ? "Yeh photo dekho." : "")).slice(0, 4000) || "…" });
    return { role: m.role === "coach" ? "model" : "user", parts };
  });
  // Gemini needs the conversation to start with the user.
  while (contents.length && contents[0].role !== "user") contents.shift();

  try {
    const { text, model } = await ask(system, contents);
    return Response.json({ reply: text, model, sources: vids.map((v) => ({ id: v.id, title: v.title })) });
  } catch (e) {
    const err = e instanceof CoachError ? e : new CoachError("Coach couldn't answer right now.", 502);
    return Response.json({ error: err.message }, { status: err.status });
  }
}
