import { authorized, unauthorized } from "@/lib/auth";
import { getSettings, listPlan, saveSettings, savePlan } from "@/lib/db";
import { DATE_RE, todayIST } from "@/lib/dates";
import { DEFAULT_SETTINGS, type PlanUpdate, type Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Plan updates: changes agreed in chat with Claude show up in the app. */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  return Response.json({ updates: await listPlan() });
}

/**
 * POST {"title","body","kind"?, "date"?, "settings"?}  — adds an update.
 * Optional "settings" applies changes to targets (e.g. {"proteinTarget": 170}).
 * DELETE {"id"} removes one.
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  if (!b || typeof b.title !== "string" || typeof b.body !== "string" || b.title.length > 120 || b.body.length > 4000)
    return Response.json({ error: "Need title (≤120) and body (≤4000)" }, { status: 400 });
  const u: PlanUpdate = {
    id: Math.random().toString(36).slice(2, 12),
    date: typeof b.date === "string" && DATE_RE.test(b.date) ? b.date : todayIST(),
    kind: ["update", "goal", "rule"].includes(b.kind) ? b.kind : "update",
    title: b.title.trim(),
    body: b.body.trim(),
  };
  const applied: Partial<Settings> = {};
  if (b.settings && typeof b.settings === "object") {
    const before = await getSettings();
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (k in b.settings && typeof b.settings[k] === typeof DEFAULT_SETTINGS[k]) (applied as Record<string, unknown>)[k] = b.settings[k];
    }
    if (Object.keys(applied).length) {
      await saveSettings(applied);
      // Remember what changed, so the app and dashboard can show "Protein 160 → 170 g".
      u.applied = Object.fromEntries(Object.entries(applied).map(([k, v]) => [k, { from: before[k as keyof Settings], to: v }]));
    }
  }
  u.at = new Date().toISOString();
  await savePlan([u, ...(await listPlan())]);
  return Response.json({ ok: true, update: u, applied });
}

export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  if (typeof b?.id !== "string") return Response.json({ error: "Missing id" }, { status: 400 });
  await savePlan((await listPlan()).filter((u) => u.id !== b.id));
  return Response.json({ ok: true });
}
