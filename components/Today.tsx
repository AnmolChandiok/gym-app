"use client";

import { useState } from "react";
import {
  cleanStreak,
  dayTitle,
  daysSinceGym,
  gymDates,
  gymDaysInMonth,
  gymDaysThisWeek,
  proteinOn,
  sessionPlan,
  suggest,
  weekStreak,
} from "@/lib/compute";
import { isMonday, prettyDate } from "@/lib/dates";
import { QUICK_FOODS } from "@/lib/foods";
import { PROGRAM } from "@/lib/program";
import type { AppState, DailyLog, FoodEntry } from "@/lib/types";
import type { Save } from "./App";
import WorkoutEditor from "./WorkoutEditor";

const uid = () => Math.random().toString(36).slice(2, 10);

export default function Today({ s, save, today }: { s: AppState; save: Save; today: string }) {
  const [editing, setEditing] = useState(false);
  const since = daysSinceGym(s, today);
  const wentToday = gymDates(s).includes(today);
  const plan = sessionPlan(s, today);
  const logged = s.workout[today];
  const { protein, kcal } = proteinOn(s, today);
  const target = s.settings.proteinTarget;
  const daily: DailyLog = s.daily[today] ?? {};
  const setDaily = (patch: Partial<DailyLog>) => save({ type: "daily", date: today, value: { ...daily, ...patch } });
  const clean = cleanStreak(s, today);
  const cheatUnlocked = clean >= 6;
  const food = s.food[today] ?? [];

  const addFood = (f: Omit<FoodEntry, "id">) =>
    save({ type: "food", date: today, value: [...food, { ...f, id: uid() }] });

  return (
    <>
      <header className="pagehead">
        <p className="muted">{prettyDate(today)}</p>
        <h1>Today</h1>
      </header>

      {since !== null && since >= 4 && !wentToday && (
        <div className="banner danger">
          ⚠️ {since} days without the gym. Don&apos;t let the gap grow — even a 30-minute restart session counts.
        </div>
      )}

      {isMonday(today) && !s.weigh[today] && (
        <div className="banner info">⚖️ Monday weigh-in: log weight and waist in Logs → Weigh-in.</div>
      )}

      <section className="stats">
        <Stat value={since === null ? "–" : since === 0 ? "Today" : `${since}d`} label="since last gym" />
        <Stat value={String(gymDaysInMonth(s, today))} label="gym days this month" />
        <Stat value={`${weekStreak(s, today)}w`} label={`streak · ${gymDaysThisWeek(s, today)}/3 this week`} />
      </section>

      <button
        className={`checkin ${wentToday ? "done" : ""}`}
        onClick={() => save({ type: "gym", date: today, on: !wentToday })}
      >
        {wentToday ? "✅ Gym day logged" : "📍 I'm at the gym"}
      </button>

      <section className="card">
        <div className="cardhead">
          <div>
            <h2>{dayTitle(plan.day)}</h2>
            <p className="muted small">
              <span className={`pill ${plan.mode}`}>{plan.mode}</span> {plan.reason}
            </p>
          </div>
        </div>
        <ul className="exlist">
          {PROGRAM[plan.day].exercises.map((ex) => {
            const sug = suggest(s, ex, plan, today);
            const done = logged?.sets[ex.id];
            return (
              <li key={ex.id}>
                <div className="exname">{ex.name}</div>
                <div className="exmeta">
                  {ex.kind === "cardio" ? (
                    <b>{sug.note}</b>
                  ) : (
                    <>
                      <b>
                        {plan.sets} × {ex.reps[0]}–{ex.reps[1]} @ {sug.kg} kg
                      </b>
                      <span className="muted small"> · {sug.note}</span>
                    </>
                  )}
                </div>
                {done && done.length > 0 && (
                  <div className="small ok">
                    ✓ {ex.kind === "cardio" ? `${done[0].reps} min` : done.map((x) => `${x.kg}×${x.reps}`).join(", ")}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <button className="primary wide" onClick={() => setEditing(true)}>
          {logged ? "Edit today's session" : "Log this session"}
        </button>
      </section>

      <section className="card">
        <div className="cardhead">
          <h2>Protein</h2>
          <span className="big">
            {protein}
            <span className="muted"> / {target} g</span>
          </span>
        </div>
        <div className="bar">
          <div className="fill" style={{ width: `${Math.min(100, (protein / target) * 100)}%` }} />
        </div>
        <p className="muted small">
          {kcal} kcal · {Math.max(0, target - protein)} g to go
        </p>
        <div className="chips">
          {QUICK_FOODS.map((f) => (
            <button key={f.name} className="chip" onClick={() => addFood(f)}>
              {f.label} <span className="muted">+{f.protein}g</span>
            </button>
          ))}
        </div>
        {food.length > 0 && (
          <ul className="foodlist">
            {food.map((f) => (
              <li key={f.id}>
                <span>{f.name}</span>
                <span className="muted">
                  {f.protein} g · {f.kcal} kcal
                </span>
                <button
                  className="x"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => save({ type: "food", date: today, value: food.filter((x) => x.id !== f.id) })}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Today&apos;s habits</h2>
        <div className="habit">
          <span>💧 Water</span>
          <div className="stepper">
            <button onClick={() => setDaily({ water: Math.max(0, (daily.water ?? 0) - 0.5) })}>−</button>
            <b>
              {daily.water ?? 0} / {s.settings.waterTarget} L
            </b>
            <button onClick={() => setDaily({ water: (daily.water ?? 0) + 0.5 })}>+</button>
          </div>
        </div>
        <div className="habit">
          <span>👟 Steps</span>
          <input
            inputMode="numeric"
            className="num"
            placeholder={String(s.settings.stepsTarget)}
            defaultValue={daily.steps ?? ""}
            key={`steps-${today}-${daily.steps ?? ""}`}
            onBlur={(e) => {
              const v = parseInt(e.target.value, 10);
              setDaily({ steps: Number.isFinite(v) ? v : undefined });
            }}
          />
        </div>
        <label className="habit">
          <span>😴 In bed by 11 last night</span>
          <input type="checkbox" checked={!!daily.bedBy11} onChange={(e) => setDaily({ bedBy11: e.target.checked })} />
        </label>
        <label className="habit">
          <span>🥗 Ate clean today</span>
          <input
            type="checkbox"
            checked={!!daily.clean}
            onChange={(e) => setDaily({ clean: e.target.checked, cheat: e.target.checked ? false : daily.cheat })}
          />
        </label>
        <div className={`cheat ${cheatUnlocked ? "unlocked" : ""}`}>
          {daily.cheat ? (
            <>🍕 Cheat meal used today. Clean-day count starts again tomorrow.</>
          ) : cheatUnlocked ? (
            <>
              <span>🍕 Cheat meal unlocked ({clean} clean days)</span>
              <button className="chip" onClick={() => setDaily({ cheat: true, clean: false })}>
                Use it
              </button>
            </>
          ) : (
            <>🔒 Cheat meal: {clean}/6 clean days (Mukesh sir&apos;s rule)</>
          )}
        </div>
      </section>

      {editing && <WorkoutEditor s={s} save={save} date={today} onClose={() => setEditing(false)} />}
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}
