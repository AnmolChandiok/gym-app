import "server-only";
import { kvDel, kvGet, kvSet } from "@/lib/db";

/**
 * Coach chats live on the server, so a question keeps being answered after the app is closed
 * and every conversation stays in History.
 *   gym:coach:chats      -> ChatMeta[] (newest first)
 *   gym:coach:chat:<id>  -> Chat
 *   gym:coach:img:<id>   -> photo data URL (kept 60 days)
 */
export interface CoachMsg {
  id: string;
  role: "user" | "coach";
  text: string;
  at: string; // ISO
  img?: boolean; // a photo is stored under gym:coach:img:<id>
  voice?: boolean; // typed by voice dictation
  status?: "pending" | "done" | "error";
  model?: string;
  sources?: { id: string; title: string }[];
  log?: { name: string; protein: number; kcal: number; done?: boolean };
  seen?: boolean; // the app has shown this reply
}

export interface Chat {
  id: string;
  title: string;
  created: string;
  updated: string;
  messages: CoachMsg[];
}

export type ChatMeta = Omit<Chat, "messages"> & { count: number; last: string; pending?: boolean };

const LIST = "gym:coach:chats";
const CHAT = (id: string) => `gym:coach:chat:${id}`;
const IMG = (id: string) => `gym:coach:img:${id}`;
const ID_RE = /^[a-z0-9]{8,24}$/;

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const validId = (id: unknown): id is string => typeof id === "string" && ID_RE.test(id);

export async function listChats(): Promise<ChatMeta[]> {
  return (await kvGet<ChatMeta[]>(LIST)) ?? [];
}

export async function getChat(id: string): Promise<Chat | null> {
  return validId(id) ? kvGet<Chat>(CHAT(id)) : null;
}

export async function saveChat(c: Chat) {
  c.updated = new Date().toISOString();
  await kvSet(CHAT(c.id), c);
  const last = ([...c.messages].reverse().find((m) => m.text)?.text ?? "Photo").replace(/\(Main Mukesh sir[^)]*\)\s*/i, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const meta: ChatMeta = {
    id: c.id,
    title: c.title,
    created: c.created,
    updated: c.updated,
    count: c.messages.length,
    last: last.slice(0, 120),
    pending: c.messages.some((m) => m.status === "pending"),
  };
  const list = (await listChats()).filter((x) => x.id !== c.id);
  await kvSet(LIST, [meta, ...list].slice(0, 300));
}

export async function deleteChat(id: string) {
  const c = await getChat(id);
  if (!c) return;
  await Promise.all(c.messages.filter((m) => m.img).map((m) => kvDel(IMG(m.id))));
  await kvDel(CHAT(id));
  await kvSet(LIST, (await listChats()).filter((x) => x.id !== id));
}

export async function saveImage(msgId: string, dataUrl: string) {
  await kvSet(IMG(msgId), dataUrl, 60 * 24 * 3600);
}

export async function getImage(msgId: string): Promise<string | null> {
  return validId(msgId) ? kvGet<string>(IMG(msgId)) : null;
}
