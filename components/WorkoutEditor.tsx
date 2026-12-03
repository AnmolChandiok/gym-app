"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clearDraft, markSynced, readDraft, toLog, writeDraft } from "@/lib/workout-draft";
import { sessionPlan, suggest } from "@/lib/compute";
import { prettyDate } from "@/lib/dates";
import { DAY_ORDER, PAIN_LABELS, dayOf } from "@/lib/program";
import type { AppState, DayKey, PainKey, SetLog, WorkoutLog } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { Pill, useSheetDrag } from "./ui";

function initialSets(s: AppState, date: string, day: DayKey): Record<string, SetLog[]> {
  const plan = sessionPlan(s, date, day);
  const out: Record<string, SetLog[]> = {};
  for (const ex of dayOf(day).exercises) {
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
  // Changes the server hasn't confirmed yet (closed Safari, no signal) win over the server copy.
  const [draft] = useState(() => {
    const d = readDraft(date);
    return d && !d.synced ? d : null;
  });
  const start = draft ?? existing;
  const [day, setDay] = useState<DayKey>(start?.day ?? sessionPlan(s, date).day);
  const [sets, setSets] = useState<Record<string, SetLog[]>>(() => start?.sets ?? initialSets(s, date, day));
  const [pain, setPain] = useState<WorkoutLog["pain"]>(start?.pain ?? {});
  const [note, setNote] = useState(start?.note ?? "");
  const plan = sessionPlan(s, date, day);
  const mode = start?.mode ?? plan.mode;

  // ---- Autosave: phone instantly, server ~0.6 s later, and again the moment you leave ----
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "local">(draft ? "local" : existing ? "saved" : "idle");
  const dirty = useRef(!!draft);
  const pending = useRef<number | null>(null);
  const latest = useRef({ day, sets, pain, note, at: 0 });
  const gymMarked = useRef(s.gym.includes(date));
  const touch = (): false => {
    dirty.current = true;
    return false;
  };

  const push = useCallback(
    async (keepalive = false) => {
      if (pending.current) {
        clearTimeout(pending.current);
        pending.current = null;
      }
      if (!dirty.current) return true;
      const v = latest.current;
      setStatus("saving");
      const ok = await save({ type: "workout", date, value: toLog({ ...v, mode }) }, { quiet: true, keepalive });
      const anyDone = Object.values(v.sets).some((xs) => xs.some((x) => x.done));
      if (ok && anyDone && !gymMarked.current) {
        gymMarked.current = true;
        save({ type: "gym", date, on: true }, { quiet: true, keepalive });
      }
      if (ok) markSynced(date, v.at);
      setStatus(ok ? "saved" : "local");
      return ok;
    },
    [save, date, mode],
  );

  useEffect(() => {
    if (!dirty.current) return;
    const at = Date.now();
    latest.current = { day, sets, pain, note, at };
    writeDraft(date, { day, mode, sets, pain, note, at, synced: false });
    setStatus("local");
    if (pending.current) clearTimeout(pending.current);
    pending.current = window.setTimeout(() => push(), 600);
  }, [day, sets, pain, note, date, mode, push]);

  // Leaving the app, locking the phone or Safari closing: send it right now.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") push(true);
    };
    const bye = () => push(true);
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", bye);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", bye);
      push(true); // sheet closed any way at all
    };
  }, [push]);

  const close = () => {
    push(true);
    onClose();
  };

  const changeDay = (d: DayKey) => {
    touch();
    setDay(d);
    setSets(existing?.day === d ? existing.sets : initialSets(s, date, d));
  };

  const update = (exId: string, i: number, field: keyof SetLog, v: string) => {
    touch();
    const n = parseFloat(v);
    setSets((prev) => ({
      ...prev,
      [exId]: prev[exId].map((x, j) => (j === i ? { ...x, [field]: Number.isFinite(n) ? n : 0 } : x)),
    }));
  };

  // Done: everything is already saved; this also counts the gym day.
  const submit = async () => {
    dirty.current = true;
    latest.current = { day, sets, pain, note, at: latest.current.at || Date.now() };
    gymMarked.current = false;
    const ok = await push();
    if (ok && !s.gym.includes(date)) await save({ type: "gym", date, on: true }, { quiet: true });
    onClose();
  };

  const drag = useSheetDrag(close);
  const totalSets = Object.values(sets).reduce((a, v) => a + v.filter((x) => x.reps > 0).length, 0);
  const doneSets = Object.values(sets).reduce((a, v) => a + v.filter((x) => x.done).length, 0);
  const toggleDone = (exId: string, i: number) =>
    touch() ||
    setSets((prev) => ({ ...prev, [exId]: prev[exId].map((x, j) => (j === i ? { ...x, done: !x.done } : x)) }));

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet" ref={drag.ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" {...drag.handle} />
        <div className="sheet-nav" {...drag.handle}>
          <button className="text-btn" onClick={close}>
            Close
          </button>
          <div className="sheet-title-stack">
            <b>{prettyDate(date)}</b>
            <span className={`save-status ${status}`} aria-live="polite">
              {status === "saving" ? "Saving…" : status === "saved" ? "Saved ✓" : status === "local" ? "Saved on phone · syncing" : "Autosaves as you go"}
            </span>
          </div>
          <button className="text-btn strong" onClick={submit}>
            Done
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
          {dayOf(day).title} · <Pill mode={plan.mode} /> · {doneSets ? `${doneSets} of ${totalSets} sets done` : `${totalSets} sets · tap a circle as you finish a set · 0 reps skips it`}
        </p>

        {dayOf(day).exercises.map((ex) => {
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
                          touch() ||
                          setSets((p) => ({
                            ...p,
                            [ex.id]: [...(p[ex.id] ?? []), { ...(p[ex.id]?.at(-1) ?? { kg: ex.start, reps: ex.reps[0] }) }],
                          }))
                        }
                      >
                        <Icon name="plus" size={15} stroke={2.4} /> Add set
                      </button>
                      {(sets[ex.id]?.length ?? 0) > 1 && (
                        <button className="text-btn red" onClick={() => touch() || setSets((p) => ({ ...p, [ex.id]: p[ex.id].slice(0, -1) }))}>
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
                  onClick={() => touch() || setPain((x) => ({ ...x, [p]: !x[p] }))}
                >
                  {PAIN_LABELS[p]}
                </button>
              ))}
            </div>
            <div className="row">
              <textarea placeholder="Notes" value={note} onChange={(e) => (touch(), setNote(e.target.value))} rows={2} />
            </div>
          </div>
          <p className="section-foot">Flagged areas pause weight increases on exercises that load them.</p>
        </section>

        <button className="btn-filled big" onClick={submit}>
          Finish session
        </button>
        {existing && (
          <button
            className="btn-plain red"
            onClick={async () => {
              if (!confirm("Delete this session log?")) return;
              dirty.current = false;
              clearDraft(date);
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
