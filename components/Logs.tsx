"use client";

import { useState } from "react";
import { cleanState, dayTitle, gymDates, gymDaysInMonth, proteinOn } from "@/lib/compute";
import { addDays, isMonday, prettyDate, weekStart } from "@/lib/dates";
import { timeLabel } from "@/lib/plan";
import { PAIN_LABELS, PROGRAM } from "@/lib/program";
import type { AppState, DailyLog, PainKey } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { Pill, Section, Switch } from "./ui";
import WorkoutEditor from "./WorkoutEditor";

type Tab = "gym" | "workouts" | "food" | "weigh" | "sleep";

export default function Logs({ s, save, today }: { s: AppState; save: Save; today: string }) {
  const [tab, setTab] = useState<Tab>("gym");
  return (
    <>
      <header className="nav-large">
        <div className="grow">
          <p className="eyebrow">Your history</p>
          <h1>Logs</h1>
          <p className="nav-sub">
            {gymDaysInMonth(s, today)} gym days in {new Date(`${today}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" })} · {Object.keys(s.workout).length} sessions logged
          </p>
        </div>
      </header>
      <div className="segmented sticky">
        {(
          [
            ["gym", "Gym"],
            ["workouts", "Sessions"],
            ["food", "Food"],
            ["weigh", "Weight"],
            ["sleep", "Sleep"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      {tab === "gym" && <GymCalendar s={s} save={save} today={today} />}
      {tab === "workouts" && <Workouts s={s} save={save} today={today} />}
      {tab === "food" && <Food s={s} save={save} today={today} />}
      {tab === "weigh" && <Weigh s={s} save={save} today={today} />}
      {tab === "sleep" && <Sleep s={s} save={save} today={today} />}
    </>
  );
}

type P = { s: AppState; save: Save; today: string };

function GymCalendar({ s, save, today }: P) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const dates = new Set(gymDates(s));
  const first = `${month}-01`;
  const gridStart = weekStart(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)).filter((d, i) => i < 35 || d.startsWith(month));
  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  };
  const count = [...dates].filter((d) => d.startsWith(month)).length;
  const label = new Date(`${first}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <Section footer="Tap a day to mark or unmark it. Use this once to enter your past Cult visits from screenshots.">
      <div className="cal-head">
        <b>{label}</b>
        <span className="secondary">{count} gym days</span>
        <div className="cal-nav">
          <button className="icon-btn tint" aria-label="Previous month" onClick={() => shift(-1)}>
            <Icon name="chevronLeft" size={20} stroke={2.4} />
          </button>
          <button className="icon-btn tint" aria-label="Next month" onClick={() => shift(1)} disabled={month >= today.slice(0, 7)}>
            <Icon name="chevron" size={20} stroke={2.4} />
          </button>
        </div>
      </div>
      <div className="cal">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <div key={i} className="cal-dow">
            {d}
          </div>
        ))}
        {cells.map((d) => {
          const on = dates.has(d);
          return (
            <button
              key={d}
              disabled={d > today}
              className={`cal-day ${d.startsWith(month) ? "" : "other"} ${on ? "on" : ""} ${d === today ? "today" : ""}`}
              onClick={() => {
                if (on && s.workout[d]) {
                  alert("This day has a logged session. Delete the session in Sessions to remove it.");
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
    </Section>
  );
}

function Workouts({ s, save, today }: P) {
  const [editDate, setEditDate] = useState<string | null>(null);
  const [newDate, setNewDate] = useState(today);
  const list = Object.entries(s.workout).sort(([a], [b]) => (a < b ? 1 : -1));
  return (
    <>
      <Section title="Log a past session">
        <div className="row">
          <input className="date-input grow" type="date" max={today} value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <button className="btn-tinted" onClick={() => setEditDate(newDate)}>
            Open
          </button>
        </div>
      </Section>
      {list.length === 0 && <p className="empty">No sessions logged yet.</p>}
      {list.map(([date, w]) => {
        const flags = (Object.keys(w.pain) as PainKey[]).filter((p) => w.pain[p]);
        return (
          <Section key={date} title={prettyDate(date)}>
            <button className="row" onClick={() => setEditDate(date)}>
              <div className="grow">
                <b>{dayTitle(w.day)}</b>
                <div className="secondary small">
                  <Pill mode={w.mode} />
                  {flags.length > 0 && <span className="red"> · {flags.map((f) => PAIN_LABELS[f]).join(", ")}</span>}
                </div>
              </div>
              <Icon name="chevron" size={16} className="chev" />
            </button>
            {PROGRAM[w.day].exercises
              .filter((ex) => w.sets[ex.id]?.length)
              .map((ex) => (
                <div key={ex.id} className="row">
                  <span className="grow">{ex.name.split(" (")[0]}</span>
                  <span className="secondary small mono">
                    {ex.kind === "cardio" ? `${w.sets[ex.id][0].reps} min` : w.sets[ex.id].map((x) => `${x.kg}×${x.reps}`).join("  ")}
                  </span>
                </div>
              ))}
            {w.note && <div className="row secondary small">“{w.note}”</div>}
          </Section>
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
  const clean = cleanState(s, date);

  const add = () => {
    if (!name.trim()) return;
    save({
      type: "food",
      date,
      value: [
        ...items,
        { id: Math.random().toString(36).slice(2, 10), name: name.trim(), protein: parseFloat(protein) || 0, kcal: parseFloat(kcal) || 0 },
      ],
    });
    setName("");
    setProtein("");
    setKcal("");
  };

  return (
    <>
      <Section>
        <div className="row">
          <input className="date-input grow" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} />
        </div>
        <div className="row totals">
          <div>
            <b className="orange">{totals.protein} g</b>
            <span className="secondary small">protein</span>
          </div>
          <div>
            <b className={totals.kcal > s.settings.kcalTarget ? "red" : ""}>{totals.kcal}</b>
            <span className="secondary small">kcal</span>
          </div>
          <div>
            <b className={clean.clean ? "green" : ""}>{daily.cheat ? "Cheat" : clean.clean ? "Clean" : "—"}</b>
            <span className="secondary small">{clean.auto ? "auto" : "day"}</span>
          </div>
        </div>
      </Section>
      <Section title="Eaten">
        {items.map((f) => (
          <div key={f.id} className="row">
            <div className="grow">
              <div>{f.name}</div>
              <div className="secondary small">
                {f.t ? `${timeLabel(f.t)} · ` : ""}
                {f.kcal} kcal
              </div>
            </div>
            <b className="orange">{f.protein} g</b>
            <button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => save({ type: "food", date, value: items.filter((x) => x.id !== f.id) })}>
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
        {items.length === 0 && <div className="row secondary">Nothing logged for this day.</div>}
      </Section>
      <Section title="Add custom food">
        <label className="row field">
          <span className="grow">Food</span>
          <input placeholder="e.g. Rajma chawal" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="row field">
          <span className="grow">Protein</span>
          <input inputMode="decimal" placeholder="g" value={protein} onChange={(e) => setProtein(e.target.value)} />
        </label>
        <label className="row field">
          <span className="grow">Calories</span>
          <input inputMode="decimal" placeholder="kcal" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        </label>
        <button className="row text-btn strong" onClick={add}>
          <Icon name="plus" size={16} stroke={2.4} /> Add
        </button>
      </Section>
      <Section footer={clean.auto ? "Not set by you — worked out from calories. Flip the switch to override." : undefined}>
        <div className="row">
          <span className="grow">Clean day</span>
          <Switch label="Clean day" checked={clean.clean} onChange={(v) => save({ type: "daily", date, value: { ...daily, clean: v } })} />
        </div>
      </Section>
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
      <Section title="Weekly check-in" footer={`Every Monday, after the toilet and before food.${isMonday(today) ? " Today is Monday." : ""}`}>
        <div className="row">
          <input className="date-input grow" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} />
        </div>
        <label className="row field">
          <span className="grow">Weight</span>
          <input inputMode="decimal" placeholder="kg" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </label>
        <label className="row field">
          <span className="grow">Waist</span>
          <input inputMode="decimal" placeholder="cm (optional)" value={waist} onChange={(e) => setWaist(e.target.value)} />
        </label>
        <button
          className="row text-btn strong"
          onClick={() => {
            const w = parseFloat(weight);
            if (!Number.isFinite(w) || w < 30 || w > 300) return alert("Enter your weight in kg");
            const wa = parseFloat(waist);
            save({ type: "weigh", date, value: { weight: w, ...(Number.isFinite(wa) ? { waist: wa } : {}) } });
            setWeight("");
            setWaist("");
          }}
        >
          <Icon name="plus" size={16} stroke={2.4} /> Save weigh-in
        </button>
      </Section>
      <Section title="History">
        {list.map(([d, w], i) => {
          const prev = list[i + 1]?.[1];
          const delta = prev ? Math.round((w.weight - prev.weight) * 10) / 10 : null;
          return (
            <div key={d} className="row">
              <div className="grow">
                <div>{prettyDate(d)}</div>
                {w.waist ? <div className="secondary small">Waist {w.waist} cm</div> : null}
              </div>
              {delta !== null && (
                <span className={`delta ${delta <= 0 ? "down" : "up"}`}>
                  {delta > 0 ? "+" : ""}
                  {delta}
                </span>
              )}
              <b>{w.weight} kg</b>
              <button className="icon-btn" aria-label="Delete" onClick={() => confirm(`Delete ${prettyDate(d)}?`) && save({ type: "weigh", date: d, value: null })}>
                <Icon name="x" size={16} />
              </button>
            </div>
          );
        })}
        {list.length === 0 && <div className="row secondary">No weigh-ins yet.</div>}
      </Section>
    </>
  );
}

function Sleep({ s, save, today }: P) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, -i));
  const upd = (d: string, patch: Partial<DailyLog>) => save({ type: "daily", date: d, value: { ...(s.daily[d] ?? {}), ...patch } });
  return (
    <Section title="Last 14 days" footer="Sleep is for the night before each date. Steps are for the date itself.">
      <div className="row sleep-row sleep-head secondary small">
        <span className="grow">Day</span>
        <span>Sleep</span>
        <span>Steps</span>
        <span>By 11</span>
      </div>
      {days.map((d) => {
        const v = s.daily[d] ?? {};
        return (
          <div key={`${d}-${v.sleepHours ?? ""}-${v.steps ?? ""}`} className="row sleep-row">
            <span className="grow small">{prettyDate(d)}</span>
            <input
              inputMode="decimal"
              aria-label="Sleep hours"
              placeholder="h"
              defaultValue={v.sleepHours ?? ""}
              onBlur={(e) => {
                const n = parseFloat(e.target.value);
                const nv = Number.isFinite(n) ? n : undefined;
                if (nv !== v.sleepHours) upd(d, { sleepHours: nv });
              }}
            />
            <input
              inputMode="numeric"
              aria-label="Steps"
              placeholder="steps"
              defaultValue={v.steps ?? ""}
              onBlur={(e) => {
                const n = parseInt(e.target.value, 10);
                const nv = Number.isFinite(n) ? n : undefined;
                if (nv !== v.steps) upd(d, { steps: nv });
              }}
            />
            <Switch label="In bed by 11" checked={!!v.bedBy11} onChange={(b) => upd(d, { bedBy11: b })} />
          </div>
        );
      })}
    </Section>
  );
}
