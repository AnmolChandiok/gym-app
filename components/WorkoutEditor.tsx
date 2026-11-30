"use client";

import { useState } from "react";
import { sessionPlan, suggest } from "@/lib/compute";
import { prettyDate } from "@/lib/dates";
import { DAY_ORDER, PAIN_LABELS, PROGRAM } from "@/lib/program";
import type { AppState, DayKey, PainKey, SetLog, WorkoutLog } from "@/lib/types";
import type { Save } from "./App";

function initialSets(s: AppState, date: string, day: DayKey): Record<string, SetLog[]> {
  const plan = sessionPlan(s, date, day);
  const out: Record<string, SetLog[]> = {};
  for (const ex of PROGRAM[day].exercises) {
    const sug = suggest(s, ex, plan, date);
    if (ex.kind === "cardio") out[ex.id] = [{ kg: 0, reps: plan.mode === "full" ? ex.reps[1] : ex.reps[0] }];
    else out[ex.id] = Array.from({ length: plan.sets }, () => ({ kg: sug.kg, reps: ex.reps[0] }));
  }
  return out;
}

export default function WorkoutEditor({
  s,
  save,
  date,
  onClose,
}: {
  s: AppState;
  save: Save;
  date: string;
  onClose: () => void;
}) {
  const existing = s.workout[date];
  const [day, setDay] = useState<DayKey>(existing?.day ?? sessionPlan(s, date).day);
  const [sets, setSets] = useState<Record<string, SetLog[]>>(() => existing?.sets ?? initialSets(s, date, day));
  const [pain, setPain] = useState<WorkoutLog["pain"]>(existing?.pain ?? {});
  const [note, setNote] = useState(existing?.note ?? "");
  const plan = sessionPlan(s, date, day);

  const changeDay = (d: DayKey) => {
    setDay(d);
    setSets(existing?.day === d ? existing.sets : initialSets(s, date, d));
  };

  const update = (exId: string, i: number, field: keyof SetLog, v: string) => {
    const n = parseFloat(v);
    setSets((prev) => ({
      ...prev,
      [exId]: prev[exId].map((x, j) => (j === i ? { ...x, [field]: Number.isFinite(n) ? n : 0 } : x)),
    }));
  };

  const submit = async () => {
    // Drop exercises left at 0 reps (skipped).
    const kept = Object.fromEntries(
      Object.entries(sets)
        .map(([k, v]) => [k, v.filter((x) => x.reps > 0)] as const)
        .filter(([, v]) => v.length > 0),
    );
    const log: WorkoutLog = { day, mode: existing?.mode ?? plan.mode, sets: kept, pain, note: note || undefined };
    await Promise.all([save({ type: "workout", date, value: log }), save({ type: "gym", date, on: true })]);
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheethead">
          <button className="link" onClick={onClose}>
            Cancel
          </button>
          <b>{prettyDate(date)}</b>
          <button className="link strong" onClick={submit}>
            Save
          </button>
        </div>

        <div className="segmented">
          {DAY_ORDER.map((d) => (
            <button key={d} className={d === day ? "active" : ""} onClick={() => changeDay(d)}>
              Day {d}
            </button>
          ))}
        </div>
        <p className="muted small center">
          {PROGRAM[day].title} · <span className={`pill ${plan.mode}`}>{plan.mode}</span> · set reps to 0 to skip
        </p>

        {PROGRAM[day].exercises.map((ex) => (
          <div key={ex.id} className="exedit">
            <div className="exname">{ex.name}</div>
            {ex.cue && <div className="muted small">{ex.cue}</div>}
            {ex.kind === "cardio" ? (
              <div className="setrow">
                <span className="muted small">Minutes</span>
                <input
                  inputMode="decimal"
                  className="num"
                  value={sets[ex.id]?.[0]?.reps ?? 0}
                  onChange={(e) => update(ex.id, 0, "reps", e.target.value)}
                />
              </div>
            ) : (
              <>
                {(sets[ex.id] ?? []).map((st, i) => (
                  <div key={i} className="setrow">
                    <span className="muted small">Set {i + 1}</span>
                    <input
                      inputMode="decimal"
                      className="num"
                      aria-label="kg"
                      value={st.kg}
                      onChange={(e) => update(ex.id, i, "kg", e.target.value)}
                    />
                    <span className="muted small">kg ×</span>
                    <input
                      inputMode="numeric"
                      className="num"
                      aria-label="reps"
                      value={st.reps}
                      onChange={(e) => update(ex.id, i, "reps", e.target.value)}
                    />
                    <span className="muted small">reps</span>
                  </div>
                ))}
                <div className="setbtns">
                  <button
                    className="chip"
                    onClick={() =>
                      setSets((p) => ({
                        ...p,
                        [ex.id]: [...(p[ex.id] ?? []), { ...(p[ex.id]?.at(-1) ?? { kg: ex.start, reps: ex.reps[0] }) }],
                      }))
                    }
                  >
                    + set
                  </button>
                  {(sets[ex.id]?.length ?? 0) > 1 && (
                    <button className="chip" onClick={() => setSets((p) => ({ ...p, [ex.id]: p[ex.id].slice(0, -1) }))}>
                      − set
                    </button>
                  )}
                  <span className="muted small">
                    target {ex.reps[0]}–{ex.reps[1]}
                  </span>
                </div>
              </>
            )}
          </div>
        ))}

        <div className="exedit">
          <div className="exname">Any pain today?</div>
          <div className="chips">
            {(Object.keys(PAIN_LABELS) as PainKey[]).map((p) => (
              <button
                key={p}
                className={`chip ${pain[p] ? "flagged" : ""}`}
                onClick={() => setPain((x) => ({ ...x, [p]: !x[p] }))}
              >
                {pain[p] ? "⚠️ " : ""}
                {PAIN_LABELS[p]}
              </button>
            ))}
          </div>
          <p className="muted small">Flagged areas pause weight increases on exercises that load them.</p>
          <textarea placeholder="Notes (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
        </div>

        <button className="primary wide" onClick={submit}>
          Save session
        </button>
        {existing && (
          <button
            className="danger-link wide"
            onClick={async () => {
              if (!confirm("Delete this session log?")) return;
              await save({ type: "workout", date, value: null });
              onClose();
            }}
          >
            Delete this session
          </button>
        )}
      </div>
    </div>
  );
}
