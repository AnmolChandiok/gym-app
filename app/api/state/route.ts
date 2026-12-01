import { authorized, unauthorized } from "@/lib/auth";
import { listPlan, loadState, storageMissing } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const [state, plan] = await Promise.all([loadState(), listPlan()]);
  return Response.json({ state, plan, storageMissing });
}
