"use client";

import { useState } from "react";
import { sessionPlan, suggest } from "@/lib/compute";
import { prettyDate } from "@/lib/dates";
import { DAY_ORDER, PAIN_LABELS, PROGRAM } from "@/lib/program";
import type { AppState, DayKey, PainKey, SetLog, WorkoutLog } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { Pill } from "./ui";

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
    // If you ticked sets off, save the ticked ones. If you ticked none (e.g. filling in a past
    // session), save every set with reps. Exercises left empty are skipped.
    const anyTicked = Object.values(sets).some((v) => v.some((x) => x.done));
    const kept = Object.fromEntries(
      Object.entries(sets)
        .map(([k, v]) => [k, v.filter((x) => x.reps > 0 && (!anyTicked || x.done || PROGRAM[day].exercises.find((e) => e.id === k)?.kind === "cardio"))] as const)
        .filter(([, v]) => v.length > 0),
    );
    const log: WorkoutLog = { day, mode: existing?.mode ?? plan.mode, sets: kept, pain, note: note || undefined };
    await Promise.all([save({ type: "workout", date, value: log }), save({ type: "gym", date, on: true })]);
    onClose();
  };

  const totalSets = Object.values(sets).reduce((a, v) => a + v.filter((x) => x.reps > 0).length, 0);
  const doneSets = Object.values(sets).reduce((a, v) => a + v.filter((x) => x.done).length, 0);
  const toggleDone = (exId: string, i: number) =>
    setSets((prev) => ({ ...prev, [exId]: prev[exId].map((x, j) => (j === i ? { ...x, done: !x.done } : x)) }));

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grabber" />
        <div className="sheet-nav">
          <button className="text-btn" onClick={onClose}>
            Cancel
          </button>
          <b>{prettyDate(date)}</b>
          <button className="text-btn strong" onClick={submit}>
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
        <p className="section-foot center">
          {PROGRAM[day].title} · <Pill mode={plan.mode} /> · {doneSets ? `${doneSets} of ${totalSets} sets done` : `${totalSets} sets · tap the circle as you finish each`}
        </p>

        {PROGRAM[day].exercises.map((ex) => {
          const sug = suggest(s, ex, plan, date);
          return (
            <section key={ex.id} className="section">
              <div className="section-head">
                <span>{ex.name}</span>
                {ex.kind === "weight" && (
                  <span className="secondary small">
                    target {ex.reps[0]}–{ex.reps[1]}
                  </span>
                )}
              </div>
              <div className="group">
                {ex.kind === "cardio" ? (
                  <label className="row field">
                    <span className="grow">Minutes</span>
                    <input
                      inputMode="decimal"
                      value={sets[ex.id]?.[0]?.reps ?? 0}
                      onChange={(e) => update(ex.id, 0, "reps", e.target.value)}
                    />
                  </label>
                ) : (
                  <>
                    {(sets[ex.id] ?? []).map((st, i) => (
                      <div key={i} className="row set-row">
                        <span className="set-no">{i + 1}</span>
                        <label className="set-field">
                          <input
                            inputMode="decimal"
                            aria-label={`Set ${i + 1} kg`}
                            value={st.kg}
                            onChange={(e) => update(ex.id, i, "kg", e.target.value)}
                          />
                          <span>kg</span>
                        </label>
                        <span className="secondary">×</span>
                        <label className="set-field">
                          <input
                            inputMode="numeric"
                            aria-label={`Set ${i + 1} reps`}
                            value={st.reps}
                            onChange={(e) => update(ex.id, i, "reps", e.target.value)}
                          />
                          <span>reps</span>
                        </label>
                        <button
                          className={`set-check ${st.done ? "done" : ""} ${st.done && st.reps >= ex.reps[1] ? "top" : ""}`}
                          aria-label={`Set ${i + 1} ${st.done ? "done" : "not done"}`}
                          aria-pressed={!!st.done}
                          onClick={() => toggleDone(ex.id, i)}
                        >
                          {st.done ? <Icon name={st.reps >= ex.reps[1] ? "bolt" : "check"} size={14} stroke={3} /> : null}
                        </button>
                      </div>
                    ))}
                    <div className="row set-actions">
                      <button
                        className="text-btn"
                        onClick={() =>
                          setSets((p) => ({
                            ...p,
                            [ex.id]: [...(p[ex.id] ?? []), { ...(p[ex.id]?.at(-1) ?? { kg: ex.start, reps: ex.reps[0] }) }],
                          }))
                        }
                      >
                        <Icon name="plus" size={15} stroke={2.4} /> Add set
                      </button>
                      {(sets[ex.id]?.length ?? 0) > 1 && (
                        <button className="text-btn red" onClick={() => setSets((p) => ({ ...p, [ex.id]: p[ex.id].slice(0, -1) }))}>
                          Remove
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
              <p className="section-foot">{ex.cue ? `${ex.cue}. ` : ""}{sug.note}</p>
            </section>
          );
        })}

        <section className="section">
          <div className="section-head">
            <span>Any pain today?</span>
          </div>
          <div className="group">
            <div className="row pain-row">
              {(Object.keys(PAIN_LABELS) as PainKey[]).map((p) => (
                <button
                  key={p}
                  className={`pain-chip ${pain[p] ? "on" : ""}`}
                  onClick={() => setPain((x) => ({ ...x, [p]: !x[p] }))}
                >
                  {PAIN_LABELS[p]}
                </button>
              ))}
            </div>
            <div className="row">
              <textarea placeholder="Notes" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            </div>
          </div>
          <p className="section-foot">Flagged areas pause weight increases on exercises that load them.</p>
        </section>

        <button className="btn-filled big" onClick={submit}>
          Save session
        </button>
        {existing && (
          <button
            className="btn-plain red"
            onClick={async () => {
              if (!confirm("Delete this session log?")) return;
              await save({ type: "workout", date, value: null });
              onClose();
            }}
          >
            Delete session
          </button>
        )}
      </div>
    </div>
  );
}
