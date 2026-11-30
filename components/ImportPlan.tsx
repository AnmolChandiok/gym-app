"use client";

import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon";
import { Section } from "./ui";

interface Ex {
  id: string;
  name: string;
  kind: "weight" | "cardio";
  reps: [number, number];
  watch: string[];
  cue?: string;
}
interface ProgramDoc {
  days: Record<string, { title: string; exercises: Ex[] }>;
  order: string[];
  source?: string;
  updatedAt?: string;
}
interface Task {
  id: string;
  title: string;
  detail?: string;
  time?: string;
  days?: number[];
  gymDaysOnly?: boolean;
}
interface Proposal {
  summary: string;
  settings: Record<string, string | number>;
  program: ProgramDoc | null;
  tasks: Task[];
  replaceTasks: boolean;
  notes: string[];
  warnings: string[];
}
interface Current {
  program: ProgramDoc;
  custom: boolean;
  tasks: Task[];
  canUndo: boolean;
  lastAt: string | null;
}

const LABELS: Record<string, [string, string]> = {
  proteinTarget: ["Protein", "g"],
  kcalTarget: ["Calories", "kcal"],
  waterTarget: ["Water", "L"],
  stepsTarget: ["Steps", ""],
  gymPerWeek: ["Gym days", "/wk"],
  gymTime: ["Gym time", ""],
  goalWeight: ["Goal weight", "kg"],
  goalDate: ["Goal date", ""],
};
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const when = (t: Task) =>
  [t.time ?? "9:00", t.gymDaysOnly ? "gym days" : t.days?.length ? t.days.map((d) => DOW[d]).join(", ") : "every day"].join(" · ");

/** Dashboard → Import a plan: paste any AI's plan, Gemini maps it to the app, you check and apply. */
export default function ImportPlan({
  appKey,
  settings,
  onToast,
  onChanged,
}: {
  appKey: string;
  settings: Record<string, string | number>;
  onToast: (m: string) => void;
  onChanged: () => void;
}) {
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [p, setP] = useState<Proposal | null>(null);
  const [parts, setParts] = useState({ settings: true, program: true, tasks: true });
  const [cur, setCur] = useState<Current | null>(null);
  const [showProgram, setShowProgram] = useState(false);

  const call = useCallback(
    async (body: object) => {
      const r = await fetch("/api/admin/import", { method: "POST", headers: { "content-type": "application/json", "x-app-key": appKey }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Something went wrong.");
      return j;
    },
    [appKey],
  );
  const loadCur = useCallback(() => {
    fetch("/api/admin/import", { headers: { "x-app-key": appKey }, cache: "no-store" })
      .then((r) => r.json())
      .then((j) => j.program && setCur(j))
      .catch(() => {});
  }, [appKey]);
  useEffect(loadCur, [loadCur]);

  const read = async () => {
    setBusy("read");
    setErr(null);
    setP(null);
    try {
      const { proposal } = await call({ action: "preview", text, source });
      setP(proposal);
      setParts({ settings: Object.keys(proposal.settings).length > 0, program: !!proposal.program, tasks: proposal.tasks.length > 0 });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const applyIt = async () => {
    if (!p) return;
    setBusy("apply");
    try {
      await call({ action: "apply", proposal: p, parts, source });
      onToast("Plan applied. The app, widgets and notifications use it now.");
      setP(null);
      setText("");
      loadCur();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const simple = async (body: object, msg: string) => {
    setBusy(JSON.stringify(body));
    try {
      await call(body);
      onToast(msg);
      loadCur();
      onChanged();
    } catch (e) {
      onToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const nothing = p && !p.program && !p.tasks.length && !Object.keys(p.settings).length;
  const anyPart = p && ((parts.settings && Object.keys(p.settings).length) || (parts.program && p.program) || (parts.tasks && p.tasks.length));

  return (
    <Section
      title="Import a plan"
      footer="Paste a plan from ChatGPT, Claude, Gemini, a coach, anything. Gemini maps it to your app: targets, workout days and daily tasks. Nothing changes until you press Apply, and you can undo the last import."
    >
      <div className="import-box">
        <input className="import-source" value={source} maxLength={60} placeholder="Where's it from? (optional, e.g. ChatGPT, Coach Rahul)" onChange={(e) => setSource(e.target.value)} />
        <textarea
          className="import-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Paste the whole plan here…\n\ne.g. Day 1 – Push: chest press 3x10, shoulder press 3x10…\nProtein 180 g, 10k steps, creatine 5 g daily…"}
          rows={7}
        />
        <button className="btn-filled" onClick={read} disabled={busy !== null || text.trim().length < 20}>
          {busy === "read" ? (
            <>
              <span className="spin" /> Gemini is reading the plan…
            </>
          ) : text.trim().length < 20 ? (
            "Paste a plan first"
          ) : (
            <>
              <Icon name="sparkle" size={17} stroke={2.4} /> Read plan with Gemini
            </>
          )}
        </button>
        {err && <p className="import-err">{err}</p>}
      </div>

      {p && (
        <div className="import-preview">
          <p className="import-summary">{p.summary}</p>
          {nothing && <p className="import-err">Gemini didn&rsquo;t find targets, workouts or tasks in that text. Paste more of the plan.</p>}
          {p.warnings.length > 0 && (
            <div className="import-warn">
              <b>⚠️ Check with your body first</b>
              <ul>
                {p.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {Object.keys(p.settings).length > 0 && (
            <label className="import-part">
              <input type="checkbox" checked={parts.settings} onChange={(e) => setParts({ ...parts, settings: e.target.checked })} />
              <div className="grow">
                <b>Targets</b>
                <div className="import-chips">
                  {Object.entries(p.settings).map(([k, v]) => (
                    <span key={k} className="dash-chip sent">
                      {LABELS[k]?.[0] ?? k} {settings[k] ?? "—"} → {v}
                      {LABELS[k]?.[1] ? ` ${LABELS[k][1]}` : ""}
                    </span>
                  ))}
                </div>
              </div>
            </label>
          )}

          {p.program && (
            <label className="import-part">
              <input type="checkbox" checked={parts.program} onChange={(e) => setParts({ ...parts, program: e.target.checked })} />
              <div className="grow">
                <b>
                  Workout · {p.program.order.length} days <span className="secondary small">(replaces your current days)</span>
                </b>
                {p.program.order.map((k) => (
                  <div key={k} className="import-day">
                    <span className="import-day-key">{k}</span>
                    <div className="grow">
                      <div className="import-day-title">{p.program!.days[k].title}</div>
                      <div className="secondary small">
                        {p.program!.days[k].exercises.map((e) => `${e.name} ${e.reps[0] === e.reps[1] ? e.reps[0] : `${e.reps[0]}–${e.reps[1]}`}${e.kind === "cardio" ? " min" : ""}`).join(" · ")}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </label>
          )}

          {p.tasks.length > 0 && (
            <label className="import-part">
              <input type="checkbox" checked={parts.tasks} onChange={(e) => setParts({ ...parts, tasks: e.target.checked })} />
              <div className="grow">
                <b>
                  Daily tasks · {p.tasks.length} <span className="secondary small">({p.replaceTasks ? "replace earlier imported tasks" : "added to To do today"})</span>
                </b>
                {p.tasks.map((t) => (
                  <div key={t.id} className="import-task">
                    <Icon name="check" size={14} stroke={2.6} /> <span className="grow">{t.title}</span>
                    <span className="secondary small">{when(t)}</span>
                  </div>
                ))}
              </div>
            </label>
          )}

          {p.notes.length > 0 && (
            <div className="import-notes">
              <b>Not tracked in the app</b>
              {p.notes.map((n) => (
                <div key={n} className="secondary small">
                  {n}
                </div>
              ))}
            </div>
          )}

          <div className="row dash-actions">
            <button className="btn-filled" onClick={applyIt} disabled={busy !== null || !anyPart}>
              {busy === "apply" ? "Applying…" : anyPart ? "Apply to my app" : "Tick something to apply"}
            </button>
            <button className="btn-tinted" onClick={() => setP(null)} disabled={busy !== null}>
              Discard
            </button>
          </div>
        </div>
      )}

      {cur && (
        <div className="import-current">
          <button className="row" onClick={() => setShowProgram(!showProgram)} aria-expanded={showProgram}>
            <div className="grow">
              <div>Workout in use: {cur.custom ? cur.program.source || "Imported plan" : "Built-in Day A/B/C"}</div>
              <div className="secondary small">{cur.program.order.map((k) => `${k} ${cur.program.days[k].title}`).join(" · ")}</div>
            </div>
            <Icon name="chevron" size={16} className={`chev ${showProgram ? "rot" : ""}`} />
          </button>
          {showProgram &&
            cur.program.order.map((k) => (
              <div key={k} className="row import-day">
                <span className="import-day-key">{k}</span>
                <div className="grow">
                  <div className="import-day-title">{cur.program.days[k].title}</div>
                  <div className="secondary small">{cur.program.days[k].exercises.map((e) => `${e.name} ${e.reps[0]}–${e.reps[1]}`).join(" · ")}</div>
                </div>
              </div>
            ))}
          {cur.tasks.map((t) => (
            <div key={t.id} className="row">
              <span className="phone-ico">
                <Icon name="check" size={15} stroke={2.4} />
              </span>
              <div className="grow">
                <div>{t.title}</div>
                <div className="secondary small">{when(t)}</div>
              </div>
              <button className="text-btn red small-btn" disabled={busy !== null} onClick={() => simple({ action: "remove-task", id: t.id }, `Removed “${t.title}”`)}>
                Remove
              </button>
            </div>
          ))}
          {(cur.custom || cur.canUndo) && (
            <div className="row dash-actions">
              {cur.canUndo && (
                <button className="btn-tinted" disabled={busy !== null} onClick={() => simple({ action: "undo" }, "Last import undone. Everything is back as it was.")}>
                  Undo last import
                </button>
              )}
              {cur.custom && (
                <button className="text-btn small-btn" disabled={busy !== null} onClick={() => simple({ action: "reset-program" }, "Back to the built-in Day A/B/C.")}>
                  Use built-in workout
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
