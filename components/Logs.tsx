"use client";

import { useState } from "react";
import { dayTitle, gymDates, proteinOn } from "@/lib/compute";
import { addDays, isMonday, prettyDate, weekStart } from "@/lib/dates";
import { PAIN_LABELS, PROGRAM } from "@/lib/program";
import type { AppState, DailyLog, PainKey } from "@/lib/types";
import type { Save } from "./App";
import WorkoutEditor from "./WorkoutEditor";

type Section = "gym" | "workouts" | "food" | "weigh" | "sleep";

export default function Logs({ s, save, today }: { s: AppState; save: Save; today: string }) {
  const [section, setSection] = useState<Section>("gym");
  return (
    <>
      <header className="pagehead">
        <h1>Logs</h1>
      </header>
      <div className="segmented scroll">
        {(
          [
            ["gym", "Gym days"],
            ["workouts", "Workouts"],
            ["food", "Food"],
            ["weigh", "Weigh-in"],
            ["sleep", "Sleep & steps"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={section === k ? "active" : ""} onClick={() => setSection(k)}>
            {l}
          </button>
        ))}
      </div>
      {section === "gym" && <GymCalendar s={s} save={save} today={today} />}
      {section === "workouts" && <Workouts s={s} save={save} today={today} />}
      {section === "food" && <Food s={s} save={save} today={today} />}
      {section === "weigh" && <Weigh s={s} save={save} today={today} />}
      {section === "sleep" && <Sleep s={s} save={save} today={today} />}
    </>
  );
}

type P = { s: AppState; save: Save; today: string };

function GymCalendar({ s, save, today }: P) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const dates = new Set(gymDates(s));
  const first = `${month}-01`;
  const gridStart = weekStart(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)).filter(
    (d, i) => i < 35 || d.startsWith(month),
  );
  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const count = [...dates].filter((d) => d.startsWith(month)).length;
  const label = new Date(`${first}T00:00:00Z`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <section className="card">
      <div className="cardhead">
        <button className="link" onClick={() => shift(-1)}>
          ‹
        </button>
        <h2>
          {label} · {count} days
        </h2>
        <button className="link" onClick={() => shift(1)}>
          ›
        </button>
      </div>
      <div className="cal">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <div key={i} className="calhead">
            {d}
          </div>
        ))}
        {cells.map((d) => {
          const on = dates.has(d);
          const hasWorkout = !!s.workout[d];
          return (
            <button
              key={d}
              disabled={d > today}
              className={`calday ${d.startsWith(month) ? "" : "other"} ${on ? "on" : ""} ${d === today ? "today" : ""}`}
              onClick={() => {
                if (hasWorkout && on) {
                  alert("This day has a workout logged. Delete the workout in Workouts to remove it.");
                  return;
                }
                save({ type: "gym", date: d, on: !on });
              }}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <p className="muted small">Tap a day to mark or unmark it. Use this to type in your Cult history once.</p>
    </section>
  );
}

function Workouts({ s, save, today }: P) {
  const [editDate, setEditDate] = useState<string | null>(null);
  const [newDate, setNewDate] = useState(today);
  const list = Object.entries(s.workout).sort(([a], [b]) => (a < b ? 1 : -1));
  return (
    <>
      <section className="card">
        <h2>Log a past session</h2>
        <div className="row">
          <input type="date" max={today} value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <button className="primary" onClick={() => setEditDate(newDate)}>
            Open
          </button>
        </div>
      </section>
      {list.length === 0 && <p className="muted center">No sessions logged yet.</p>}
      {list.map(([date, w]) => {
        const flags = (Object.keys(w.pain) as PainKey[]).filter((p) => w.pain[p]);
        return (
          <section key={date} className="card tappable" onClick={() => setEditDate(date)}>
            <div className="cardhead">
              <div>
                <h2>{dayTitle(w.day)}</h2>
                <p className="muted small">
                  {prettyDate(date)} · <span className={`pill ${w.mode}`}>{w.mode}</span>
                  {flags.length > 0 && <> · ⚠️ {flags.map((f) => PAIN_LABELS[f]).join(", ")}</>}
                </p>
              </div>
            </div>
            <ul className="compact">
              {PROGRAM[w.day].exercises
                .filter((ex) => w.sets[ex.id]?.length)
                .map((ex) => (
                  <li key={ex.id}>
                    <span>{ex.name}</span>
                    <span className="muted">
                      {ex.kind === "cardio"
                        ? `${w.sets[ex.id][0].reps} min`
                        : w.sets[ex.id].map((x) => `${x.kg}×${x.reps}`).join("  ")}
                    </span>
                  </li>
                ))}
            </ul>
            {w.note && <p className="small muted">“{w.note}”</p>}
          </section>
        );
      })}
      {editDate && <WorkoutEditor s={s} save={save} date={editDate} onClose={() => setEditDate(null)} />}
    </>
  );
}

function Food({ s, save, today }: P) {
  const [date, setDate] = useState(today);
  const [name, setName] = useState("");
  const [protein, setProtein] = useState("");
  const [kcal, setKcal] = useState("");
  const items = s.food[date] ?? [];
  const totals = proteinOn(s, date);
  const daily = s.daily[date] ?? {};

  const add = () => {
    if (!name.trim()) return;
    save({
      type: "food",
      date,
      value: [
        ...items,
        {
          id: Math.random().toString(36).slice(2, 10),
          name: name.trim(),
          protein: parseFloat(protein) || 0,
          kcal: parseFloat(kcal) || 0,
        },
      ],
    });
    setName("");
    setProtein("");
    setKcal("");
  };

  return (
    <>
      <section className="card">
        <div className="row">
          <input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} />
        </div>
        <p>
          <b>{totals.protein} g</b> protein · <b>{totals.kcal}</b> kcal
          {daily.clean && " · 🥗 clean"}
          {daily.cheat && " · 🍕 cheat"}
        </p>
        <ul className="foodlist">
          {items.map((f) => (
            <li key={f.id}>
              <span>{f.name}</span>
              <span className="muted">
                {f.protein} g · {f.kcal} kcal
              </span>
              <button
                className="x"
                aria-label={`Remove ${f.name}`}
                onClick={() => save({ type: "food", date, value: items.filter((x) => x.id !== f.id) })}
              >
                ×
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="muted">Nothing logged for this day.</li>}
        </ul>
      </section>
      <section className="card">
        <h2>Add food</h2>
        <input placeholder="What did you eat?" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row">
          <input inputMode="decimal" placeholder="Protein g" value={protein} onChange={(e) => setProtein(e.target.value)} />
          <input inputMode="decimal" placeholder="kcal" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        </div>
        <button className="primary wide" onClick={add}>
          Add
        </button>
        <label className="habit">
          <span>🥗 This day was clean</span>
          <input
            type="checkbox"
            checked={!!daily.clean}
            onChange={(e) => save({ type: "daily", date, value: { ...daily, clean: e.target.checked } })}
          />
        </label>
      </section>
    </>
  );
}

function Weigh({ s, save, today }: P) {
  const [date, setDate] = useState(today);
  const [weight, setWeight] = useState("");
  const [waist, setWaist] = useState("");
  const list = Object.entries(s.weigh).sort(([a], [b]) => (a < b ? 1 : -1));
  return (
    <>
      <section className="card">
        <h2>Weekly check-in</h2>
        <p className="muted small">
          Every Monday, first thing after waking, before food.{" "}
          {isMonday(today) ? "Today is Monday ✅" : ""}
        </p>
        <input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} />
        <div className="row">
          <input inputMode="decimal" placeholder="Weight kg" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <input inputMode="decimal" placeholder="Waist cm (opt.)" value={waist} onChange={(e) => setWaist(e.target.value)} />
        </div>
        <button
          className="primary wide"
          onClick={() => {
            const w = parseFloat(weight);
            if (!Number.isFinite(w) || w < 30 || w > 300) return alert("Enter your weight in kg");
            const wa = parseFloat(waist);
            save({ type: "weigh", date, value: { weight: w, ...(Number.isFinite(wa) ? { waist: wa } : {}) } });
            setWeight("");
            setWaist("");
          }}
        >
          Save
        </button>
      </section>
      <section className="card">
        <h2>History</h2>
        <ul className="compact">
          {list.map(([d, w], i) => {
            const prev = list[i + 1]?.[1];
            const delta = prev ? Math.round((w.weight - prev.weight) * 10) / 10 : null;
            return (
              <li key={d}>
                <span>{prettyDate(d)}</span>
                <span>
                  <b>{w.weight} kg</b>
                  {w.waist ? <span className="muted"> · {w.waist} cm</span> : null}
                  {delta !== null && (
                    <span className={delta <= 0 ? "ok" : "bad"}>
                      {" "}
                      {delta > 0 ? "+" : ""}
                      {delta}
                    </span>
                  )}
                </span>
                <button
                  className="x"
                  aria-label="Delete"
                  onClick={() => confirm(`Delete ${prettyDate(d)}?`) && save({ type: "weigh", date: d, value: null })}
                >
                  ×
                </button>
              </li>
            );
          })}
          {list.length === 0 && <li className="muted">No weigh-ins yet.</li>}
        </ul>
      </section>
    </>
  );
}

function Sleep({ s, save, today }: P) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, -i));
  const upd = (d: string, patch: Partial<DailyLog>) =>
    save({ type: "daily", date: d, value: { ...(s.daily[d] ?? {}), ...patch } });
  return (
    <section className="card">
      <h2>Last 14 days</h2>
      <p className="muted small">Sleep hours, steps, and whether you were in bed by 11.</p>
      <div className="sleepgrid">
        <span className="muted small">Day</span>
        <span className="muted small">Sleep h</span>
        <span className="muted small">Steps</span>
        <span className="muted small">By 11</span>
        {days.map((d) => {
          const v = s.daily[d] ?? {};
          return (
            <Row key={`${d}-${v.sleepHours ?? ""}-${v.steps ?? ""}`}>
              <span className="small">{prettyDate(d)}</span>
              <input
                inputMode="decimal"
                className="num"
                defaultValue={v.sleepHours ?? ""}
                onBlur={(e) => {
                  const n = parseFloat(e.target.value);
                  if ((Number.isFinite(n) ? n : undefined) !== v.sleepHours)
                    upd(d, { sleepHours: Number.isFinite(n) ? n : undefined });
                }}
              />
              <input
                inputMode="numeric"
                className="num"
                defaultValue={v.steps ?? ""}
                onBlur={(e) => {
                  const n = parseInt(e.target.value, 10);
                  if ((Number.isFinite(n) ? n : undefined) !== v.steps) upd(d, { steps: Number.isFinite(n) ? n : undefined });
                }}
              />
              <input type="checkbox" checked={!!v.bedBy11} onChange={(e) => upd(d, { bedBy11: e.target.checked })} />
            </Row>
          );
        })}
      </div>
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
