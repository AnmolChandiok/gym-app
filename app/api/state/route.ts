import { authorized, unauthorized } from "@/lib/auth";
import { loadState, storageMissing } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  return Response.json({ state: await loadState(), storageMissing });
}
