import { authorized, unauthorized } from "@/lib/auth";
import { getImage } from "@/lib/coach/chats";

export const dynamic = "force-dynamic";

/** GET ?id=<msgId>&key=<APP_KEY> — a photo sent to the Coach (for <img> tags, so the key rides in the URL). */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const data = await getImage(new URL(req.url).searchParams.get("id") ?? "");
  const m = data && /^data:(image\/(?:jpeg|png|webp|gif|heic|heif));base64,(.+)$/.exec(data);
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
