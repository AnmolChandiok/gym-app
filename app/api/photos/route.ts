import { authorized, unauthorized } from "@/lib/auth";
import { addPhoto, listPhotos } from "@/lib/db";
import { DATE_RE, todayIST } from "@/lib/dates";
import type { PhotoMeta } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_CHARS = 900_000; // ~650 KB image; the app compresses to ~150–300 KB

export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  return Response.json({ photos: await listPhotos() });
}

/** POST {"dataUrl":"data:image/webp;base64,…","date"?,"weight"?,"w","h"} */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const text = await req.text();
  if (text.length > MAX_CHARS + 2000) return Response.json({ error: "Photo too large" }, { status: 413 });
  let b;
  try {
    b = JSON.parse(text || "{}");
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const m = typeof b.dataUrl === "string" ? b.dataUrl.match(/^data:(image\/(webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/) : null;
  if (!m || b.dataUrl.length > MAX_CHARS) return Response.json({ error: "Send a compressed image as a data URL" }, { status: 400 });
  const meta: PhotoMeta = {
    id: Math.random().toString(36).slice(2, 12) + Date.now().toString(36),
    date: typeof b.date === "string" && DATE_RE.test(b.date) ? b.date : todayIST(),
    weight: typeof b.weight === "number" && b.weight > 30 && b.weight < 300 ? b.weight : undefined,
    w: Math.min(4000, Math.max(1, Number(b.w) || 0)),
    h: Math.min(4000, Math.max(1, Number(b.h) || 0)),
    bytes: Math.round((m[3].length * 3) / 4),
    type: m[1],
  };
  await addPhoto(meta, b.dataUrl);
  return Response.json({ ok: true, photo: meta });
}
