import "server-only";
import { listPlan, loadState } from "@/lib/db";
import { todayIST } from "@/lib/dates";
import { sendToAll } from "@/lib/push";
import { getChat, getImage, saveChat, type CoachMsg } from "./chats";
import { ask, CoachError, type Turn } from "./gemini";
import { systemPrompt, videoContext } from "./prompt";
import { searchVideos } from "./search";

/** Pull the hidden <<log {...}>> line and stray [videoId] tags out of a reply. */
export function cleanReply(raw: string): { text: string; log?: CoachMsg["log"] } {
  const m = /<<log\s*(\{[\s\S]*?\})\s*>>/.exec(raw);
  let text = raw.replace(/ ?\[[\w-]{11}\]/g, "");
  if (!m) return { text: text.trim() };
  text = text.replace(/<<log\s*\{[\s\S]*?\}\s*>>/, "").trim();
  try {
    const j = JSON.parse(m[1]);
    const protein = Math.round(Number(j.protein));
    const kcal = Math.round(Number(j.kcal));
    if (typeof j.name === "string" && protein >= 0 && protein < 300 && kcal >= 0 && kcal < 5000)
      return { text, log: { name: j.name.slice(0, 60), protein, kcal } };
  } catch {}
  return { text };
}

/**
 * Answer the pending coach message `pendingId` in chat `chatId`. Runs on the server after the
 * request has returned, so it finishes even if the app is closed. If nobody has looked at the
 * reply a few seconds after it lands, a notification says it's ready.
 */
export async function answer(chatId: string, pendingId: string) {
  const chat = await getChat(chatId);
  if (!chat) return;
  const idx = chat.messages.findIndex((m) => m.id === pendingId);
  if (idx < 1) return;
  const history = chat.messages.slice(0, idx).filter((m) => m.role === "user" || m.status !== "error");
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  if (!lastUser) return;

  let result: Partial<CoachMsg>;
  try {
    const today = todayIST();
    const [state, plan] = await Promise.all([loadState(), listPlan()]);
    const users = history.filter((m) => m.role === "user");
    let vids = searchVideos(lastUser.text, 2);
    const prev = users.at(-2)?.text;
    if (vids.length < 2 && prev) vids = [...vids, ...searchVideos(prev, 2).filter((v) => !vids.some((x) => x.id === v.id))].slice(0, 2);
    const system = systemPrompt(state, today, plan) + (vids.length ? `\n\n---\n\n${videoContext(vids)}` : "");

    const recent = history.slice(-12);
    const contents: Turn[] = [];
    for (const m of recent) {
      const parts: Turn["parts"] = [];
      if (m.img && m.id === lastUser.id) {
        const data = await getImage(m.id);
        const match = data && /^data:(image\/[a-z+]+);base64,(.+)$/.exec(data);
        if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
      }
      parts.push({ text: (m.text || (m.img ? "Yeh photo dekho." : "…")).slice(0, 4000) });
      contents.push({ role: m.role === "coach" ? "model" : "user", parts });
    }
    while (contents.length && contents[0].role !== "user") contents.shift();

    const { text, model } = await ask(system, contents, 44_000, { hedgeMs: 4_000 });
    const { text: clean, log } = cleanReply(text);
    result = { text: clean, model, log, status: "done", sources: vids.map((v) => ({ id: v.id, title: v.title })) };
  } catch (e) {
    result = { text: e instanceof CoachError ? e.message : "Coach couldn't answer right now. Tap Retry.", status: "error" };
  }

  // Re-read: the chat may have changed (e.g. a Log it tap) while Gemini was thinking.
  const fresh = await getChat(chatId);
  if (!fresh) return;
  const msg = fresh.messages.find((m) => m.id === pendingId);
  if (!msg) return;
  Object.assign(msg, result, { at: new Date().toISOString() });
  await saveChat(fresh);

  if (result.status !== "done") return;
  await new Promise((r) => setTimeout(r, 6_000));
  const after = await getChat(chatId);
  if (after?.messages.find((m) => m.id === pendingId)?.seen) return;
  const body = (result.text ?? "").replace(/\*\*/g, "").replace(/\(Main Mukesh sir[^)]*\)\s*/i, "").replace(/\s+/g, " ").trim();
  await sendToAll({ title: "Coach ka jawab aa gaya 💬", body: body.slice(0, 140) + (body.length > 140 ? "…" : ""), url: "/?go=coach", tag: "coach-reply" }).catch(() => {});
}
