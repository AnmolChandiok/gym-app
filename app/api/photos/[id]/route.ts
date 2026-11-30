import { authorized, unauthorized } from "@/lib/auth";
import { deletePhoto, getPhoto } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!authorized(req)) return unauthorized();
  const { id } = await ctx.params;
  const dataUrl = await getPhoto(id);
  const m = dataUrl?.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "content-type": m[1], "cache-control": "private, max-age=31536000, immutable" },
  });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!authorized(req)) return unauthorized();
  const { id } = await ctx.params;
  await deletePhoto(id);
  return Response.json({ ok: true });
}
