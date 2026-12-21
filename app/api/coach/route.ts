import { after } from "next/server";
import { authorized, unauthorized } from "@/lib/auth";
import { deleteChat, getChat, listChats, newId, saveChat, saveImage, validId, type Chat, type CoachMsg } from "@/lib/coach/chats";
import { models } from "@/lib/coach/gemini";
import { answer } from "@/lib/coach/run";

export const dynamic = "force-dynamic";

/** A reply still "pending" after 2 minutes was cut off (server stopped): let it be retried. */
async function expireStale(chat: Chat) {
  const cutoff = Date.now() - 120_000;
  const stale = chat.messages.filter((m) => m.status === "pending" && Date.parse(m.at) < cutoff);
  if (!stale.length) return;
  stale.forEach((m) => Object.assign(m, { status: "error", text: "This answer got cut off. Tap Retry." }));
  await saveChat(chat);
}
// The answer is written after the response returns (see after() below); give it time to finish.
export const maxDuration = 60;

/**
 * GET                 -> {ready, models}
 * GET ?chats=1        -> {chats: ChatMeta[]}        (history, newest first)
 * GET ?chat=<id>      -> {chat}                     (&seen=1 marks finished replies as read)
 */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const url = new URL(req.url);
  if (url.searchParams.get("chats")) return Response.json({ chats: await listChats() });
  const id = url.searchParams.get("chat");
  if (id) {
    const chat = await getChat(id);
    if (!chat) return Response.json({ error: "Chat not found" }, { status: 404 });
    await expireStale(chat);
    if (url.searchParams.get("seen")) {
      const unseen = chat.messages.filter((m) => m.role === "coach" && m.status !== "pending" && !m.seen);
      if (unseen.length) {
        unseen.forEach((m) => (m.seen = true));
        await saveChat(chat);
      }
    }
    return Response.json({ chat }, { headers: { "cache-control": "no-store" } });
  }
  return Response.json({ ready: !!process.env.GEMINI_API_KEY, models: models() });
}

/**
 * Send:  {"chat"?: id, "text", "image"?: dataURL, "voice"?: bool}
 * Retry: {"chat": id, "retry": coachMsgId}
 * Returns {chat} straight away with a pending reply; the answer is generated on the server.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  if (!b) return Response.json({ error: "Bad request" }, { status: 400 });
  const now = new Date().toISOString();

  let chat: Chat | null = validId(b.chat) ? await getChat(b.chat) : null;
  if (chat) await expireStale(chat);
  if (chat?.messages.some((m) => m.status === "pending"))
    return Response.json({ error: "Coach is still answering the last message", chat }, { status: 409 });

  let pending: CoachMsg;
  if (validId(b.retry)) {
    if (!chat) return Response.json({ error: "Chat not found" }, { status: 404 });
    const i = chat.messages.findIndex((m) => m.id === b.retry && m.role === "coach");
    if (i < 0) return Response.json({ error: "Message not found" }, { status: 404 });
    pending = { id: newId(), role: "coach", text: "", at: now, status: "pending" };
    // Replace that answer (and anything after it) with a fresh one.
    chat.messages = [...chat.messages.slice(0, i), pending];
  } else {
    const text = typeof b.text === "string" ? b.text.trim() : "";
    // Photos only: an SVG "image" can carry script that would run on this site when opened.
    const image = typeof b.image === "string" && /^data:image\/(jpeg|png|webp|gif|heic|heif);base64,/.test(b.image) ? b.image : null;
    if (!text && !image) return Response.json({ error: "Send a question" }, { status: 400 });
    if (text.length > 4000 || (image && image.length > 2_500_000)) return Response.json({ error: "Message or photo too large" }, { status: 413 });
    if (!chat) chat = { id: newId(), title: (text || "Food photo").replace(/\s+/g, " ").slice(0, 60), created: now, updated: now, messages: [] };
    const mine: CoachMsg = { id: newId(), role: "user", text, at: now, img: !!image, voice: !!b.voice };
    if (image) await saveImage(mine.id, image);
    pending = { id: newId(), role: "coach", text: "", at: now, status: "pending" };
    chat.messages.push(mine, pending);
  }
  await saveChat(chat);
  const chatId = chat.id;
  const pendingId = pending.id;
  after(() => answer(chatId, pendingId));
  return Response.json({ chat });
}

/** PATCH {"chat", "msg", "logged": true} — remember a meal was logged from this reply. */
export async function PATCH(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  const chat = b && validId(b.chat) ? await getChat(b.chat) : null;
  const m = chat?.messages.find((x) => x.id === b?.msg);
  if (!chat || !m?.log) return Response.json({ error: "Not found" }, { status: 404 });
  m.log.done = true;
  await saveChat(chat);
  return Response.json({ chat });
}

/** DELETE ?chat=<id> — remove a conversation from History. */
export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();
  const id = new URL(req.url).searchParams.get("chat");
  if (!validId(id)) return Response.json({ error: "Bad id" }, { status: 400 });
  await deleteChat(id);
  return Response.json({ ok: true });
}
