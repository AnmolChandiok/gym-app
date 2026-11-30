import { authorized, unauthorized } from "@/lib/auth";
import { getProgram, getTasks, saveProgram, saveTasks } from "@/lib/db";
import { CoachError } from "@/lib/coach/gemini";
import { apply, lastImport, preview, undoLast, type Proposal } from "@/lib/importer";
import { DEFAULT_ORDER, DEFAULT_PROGRAM } from "@/lib/program";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET → what's in use now: program (or the built-in one), imported tasks, and whether Undo is possible. */
export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  const [program, tasks, last] = await Promise.all([getProgram(), getTasks(), lastImport()]);
  return Response.json({
    program: program ?? { days: DEFAULT_PROGRAM, order: DEFAULT_ORDER, source: "Built-in program" },
    custom: !!program,
    tasks,
    canUndo: !!last,
    lastAt: last?.at ?? null,
  });
}

/**
 * {"action":"preview","text","source"?}                    → {proposal}
 * {"action":"apply","proposal","parts":{settings,program,tasks},"source"?} → {update}
 * {"action":"undo"} · {"action":"reset-program"} · {"action":"remove-task","id"}
 */
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const b = await req.json().catch(() => null);
  const source = typeof b?.source === "string" ? b.source.trim().slice(0, 60) : "";
  try {
    if (b?.action === "preview") {
      const text = typeof b.text === "string" ? b.text.trim() : "";
      if (text.length < 20) return Response.json({ error: "Paste the plan first (at least a few lines)." }, { status: 400 });
      return Response.json({ proposal: await preview(text, source) });
    }
    if (b?.action === "apply") {
      const p = b.proposal as Proposal;
      if (!p || typeof p !== "object" || !Array.isArray(p.tasks)) return Response.json({ error: "Preview the plan first." }, { status: 400 });
      const parts = { settings: b.parts?.settings !== false, program: b.parts?.program !== false, tasks: b.parts?.tasks !== false };
      return Response.json({ update: await apply(p, parts, source) });
    }
    if (b?.action === "undo") {
      await undoLast();
      return Response.json({ ok: true });
    }
    if (b?.action === "reset-program") {
      await saveProgram(null);
      return Response.json({ ok: true });
    }
    if (b?.action === "remove-task") {
      await saveTasks((await getTasks()).filter((t) => t.id !== b.id));
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    const status = e instanceof CoachError ? e.status : 400;
    return Response.json({ error: (e as Error).message || "Something went wrong." }, { status });
  }
}
