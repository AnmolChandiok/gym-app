"use client";

import { useState } from "react";
import {
  cleanState,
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
import { addDays, weekStart } from "@/lib/dates";
import { QUICK_FOODS } from "@/lib/foods";
import { dailyPlan, gymDecision, insights, timeLabel, upNext, type Action, type PlanItem } from "@/lib/plan";
import { PROGRAM } from "@/lib/program";
import type { AppState, DailyLog, FoodEntry } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { Pill, Rings, Section, Stepper, Switch, Tile } from "./ui";
import WorkoutEditor from "./WorkoutEditor";

const uid = () => Math.random().toString(36).slice(2, 10);
const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

type SheetKind = "weigh" | "sleep" | "steps" | "clean" | null;

export default function Today({ s, save, today, now }: { s: AppState; save: Save; today: string; now: number }) {
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const st = s.settings;
  const since = daysSinceGym(s, today);
  const wentToday = gymDates(s).includes(today);
  const plan = sessionPlan(s, today);
  const gd = gymDecision(s, today);
  const logged = s.workout[today];
  const { protein, kcal } = proteinOn(s, today);
  const daily: DailyLog = s.daily[today] ?? {};
  const setDaily = (patch: Partial<DailyLog>) => save({ type: "daily", date: today, value: { ...daily, ...patch } });
  const food = s.food[today] ?? [];
  const items = dailyPlan(s, today, now);
  const notes = insights(s, today, now);
  const clean = cleanState(s, today);
  const cs = cleanStreak(s, today);

  const addFood = (f: Omit<FoodEntry, "id">) =>
    save({ type: "food", date: today, value: [...food, { ...f, id: uid(), t: clock() }] });

  const run = (a?: Action) => {
    if (!a) return;
    if (a.kind === "workout") setEditing(true);
    else if (a.kind === "water") setDaily({ water: (daily.water ?? 0) + 0.5 });
    else if (a.kind === "food") document.getElementById("protein")?.scrollIntoView({ behavior: "smooth", block: "start" });
    else if (a.kind === "checkin") save({ type: "gym", date: today, on: true });
    else setSheet(a.kind);
  };

  const next = upNext(items);
  const doneCount = items.filter((i) => i.status === "done").length;

  const dateLabel = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <header className="large-title">
        <p className="eyebrow">{dateLabel}</p>
        <h1>Today</h1>
      </header>

      {since !== null && since >= 4 && !wentToday && (
        <div className="alert">
          <Tile icon="warn" tint="--red" />
          <div>
            <b>{since} days without the gym</b>
            <p>Don&apos;t let the gap grow. A 30-minute restart session still counts.</p>
          </div>
        </div>
      )}

      {/* Up next */}
      <section className="hero">
        <div className="hero-top">
          <span className="hero-label">
            {next ? (next.status === "now" ? "Do now" : `Next · ${timeLabel(next.time)}`) : "Today"}
          </span>
          <span className="hero-count">
            {doneCount}/{items.length} done
          </span>
        </div>
        {next ? (
          <button className="hero-body" onClick={() => run(next.action)}>
            <Tile icon={next.icon} tint={next.tint} size={44} />
            <div>
              <h2>{next.title}</h2>
              <p>{next.detail}</p>
            </div>
            {next.action && <Icon name="chevron" size={18} className="chev" />}
          </button>
        ) : (
          <div className="hero-body">
            <Tile icon="check" tint="--green" size={44} />
            <div>
              <h2>Day complete</h2>
              <p>Everything on today&apos;s list is done or past. Sleep by 11.</p>
            </div>
          </div>
        )}
        <div className="hero-bar">
          <div style={{ width: `${(doneCount / items.length) * 100}%` }} />
        </div>
      </section>

      {/* Rings */}
      <Section>
        <div className="rings-card">
          <Rings
            rings={[
              { value: protein / st.proteinTarget, color: "--orange" },
              { value: (daily.water ?? 0) / st.waterTarget, color: "--blue" },
              { value: (daily.steps ?? 0) / st.stepsTarget, color: "--green" },
            ]}
          />
          <div className="ring-legend">
            <div>
              <span className="lbl">Protein</span>
              <b style={{ color: "var(--orange)" }}>
                {protein}
                <small>/{st.proteinTarget} g</small>
              </b>
            </div>
            <div>
              <span className="lbl">Water</span>
              <b style={{ color: "var(--blue)" }}>
                {daily.water ?? 0}
                <small>/{st.waterTarget} L</small>
              </b>
            </div>
            <div>
              <span className="lbl">Steps</span>
              <b style={{ color: "var(--green)" }}>
                {(daily.steps ?? 0).toLocaleString("en-IN")}
                <small>/{(st.stepsTarget / 1000).toFixed(0)}k</small>
              </b>
            </div>
          </div>
        </div>
        <div className="row kcal-row">
          <span className="secondary">Calories</span>
          <span className={kcal > st.kcalTarget ? "red" : ""}>
            <b>{kcal.toLocaleString("en-IN")}</b> <span className="secondary">/ {st.kcalTarget.toLocaleString("en-IN")} kcal</span>
          </span>
        </div>
      </Section>

      {/* Stats */}
      <div className="stat-grid">
        <Stat value={since === null ? "–" : since === 0 ? "Today" : `${since}d`} label="Last gym" tint={since !== null && since >= 4 ? "--red" : undefined} />
        <Stat value={`${gymDaysThisWeek(s, today)}/${st.gymPerWeek}`} label="This week" />
        <Stat value={String(gymDaysInMonth(s, today))} label="This month" />
        <Stat value={`${weekStreak(s, today, st.gymPerWeek)}w`} label="Streak" />
      </div>

      {/* Plan */}
      <Section title="Your day" footer="Ticks happen by themselves as you log. Tap any row to do it.">
        {items.map((it) => (
          <PlanRow key={it.id} it={it} onClick={() => run(it.action)} />
        ))}
      </Section>

      {/* Workout */}
      <Section
        title={gd.gym ? "Workout" : "Recovery day"}
        action={
          <button
            className={`text-btn ${wentToday ? "green" : ""}`}
            onClick={() => save({ type: "gym", date: today, on: !wentToday })}
          >
            <Icon name={wentToday ? "check" : "pin"} size={15} stroke={2.4} /> {wentToday ? "Checked in" : "I'm at the gym"}
          </button>
        }
        footer={gd.gym ? plan.reason : `${gd.why}. Want to train anyway? Today's session is below.`}
      >
        <div className="row workout-head">
          <Tile icon="dumbbell" tint="--green" size={36} />
          <div className="grow">
            <b>{dayTitle(plan.day)}</b>
            <div className="secondary small">
              <Pill mode={plan.mode} /> {plan.sets} sets · week {plan.week} of 8
            </div>
          </div>
        </div>
        {PROGRAM[plan.day].exercises.map((ex) => {
          const sug = suggest(s, ex, plan, today);
          const done = logged?.sets[ex.id];
          const up = sug.last && sug.kg > Math.max(...sug.last.map((x) => x.kg));
          return (
            <div key={ex.id} className="row ex-row">
              <div className="grow">
                <div>{ex.name}</div>
                <div className="secondary small">{done?.length ? <span className="green">✓ {ex.kind === "cardio" ? `${done[0].reps} min` : done.map((x) => `${x.kg}×${x.reps}`).join(" · ")}</span> : sug.note}</div>
              </div>
              <div className="ex-target">
                {ex.kind === "cardio" ? (
                  <b>{plan.mode === "full" ? ex.reps[1] : ex.reps[0]} min</b>
                ) : (
                  <>
                    <b>
                      {sug.kg} kg {up && <span className="up">▲</span>}
                    </b>
                    <span className="secondary small">
                      {plan.sets}×{ex.reps[0]}–{ex.reps[1]}
                    </span>
                  </>
                )}
              </div>
            </div>
          );
        })}
        <div className="row">
          <button className="btn-filled" onClick={() => setEditing(true)}>
            {logged ? "Edit today's session" : "Start workout"}
          </button>
        </div>
      </Section>

      {/* Protein */}
      <div id="protein" />
      <Section
        title="Add food"
        footer={protein < st.proteinTarget ? `${st.proteinTarget - protein} g protein to go. Custom foods: Logs → Food.` : "Protein target hit 💪"}
      >
        <div className="chip-scroll">
          {QUICK_FOODS.map((f) => (
            <button key={f.name} className="food-chip" onClick={() => addFood(f)}>
              <span className="food-emoji">{f.label.split(" ")[0]}</span>
              <span className="food-name">{f.label.split(" ").slice(1).join(" ")}</span>
              <span className="food-p">+{f.protein} g</span>
            </button>
          ))}
        </div>
        {food.map((f) => (
          <div key={f.id} className="row">
            <div className="grow">
              <div>{f.name}</div>
              <div className="secondary small">
                {f.t ? `${timeLabel(f.t)} · ` : ""}
                {f.kcal} kcal
              </div>
            </div>
            <b className="orange">{f.protein} g</b>
            <button
              className="icon-btn"
              aria-label={`Remove ${f.name}`}
              onClick={() => save({ type: "food", date: today, value: food.filter((x) => x.id !== f.id) })}
            >
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </Section>

      {/* Habits */}
      <Section title="Habits">
        <div className="row">
          <Tile icon="drop" tint="--blue" />
          <span className="grow">
            Water <span className="secondary">· {daily.water ?? 0} L</span>
          </span>
          <Stepper
            label="water"
            onMinus={() => setDaily({ water: Math.max(0, (daily.water ?? 0) - 0.5) })}
            onPlus={() => setDaily({ water: (daily.water ?? 0) + 0.5 })}
          />
        </div>
        <button className="row" onClick={() => setSheet("steps")}>
          <Tile icon="walk" tint="--green" />
          <span className="grow">Steps</span>
          <span className="secondary">{daily.steps ? daily.steps.toLocaleString("en-IN") : "Add"}</span>
          <Icon name="chevron" size={16} className="chev" />
        </button>
        <button className="row" onClick={() => setSheet("sleep")}>
          <Tile icon="moon" tint="--indigo" />
          <span className="grow">Last night</span>
          <span className="secondary">
            {daily.sleepHours ? `${daily.sleepHours} h${daily.bedBy11 ? " · by 11 ✓" : ""}` : "Add"}
          </span>
          <Icon name="chevron" size={16} className="chev" />
        </button>
        <div className="row">
          <Tile icon="check" tint="--pink" />
          <span className="grow">
            Clean eating{" "}
            {clean.auto && <span className="secondary small">· auto{clean.clean ? " ✓" : ""}</span>}
          </span>
          <Switch
            label="Clean eating today"
            checked={clean.clean}
            onChange={(v) => setDaily({ clean: v, cheat: v ? false : daily.cheat })}
          />
        </div>
        <div className="row">
          <Tile icon={cs >= 6 && !daily.cheat ? "flame" : "lock"} tint={cs >= 6 ? "--orange" : "--gray"} />
          <div className="grow">
            <div>Cheat meal</div>
            <div className="secondary small">
              {daily.cheat ? "Used today — the count restarts tomorrow" : cs >= 6 ? `Unlocked · ${cs} clean days` : `${cs} of 6 clean days · Mukesh sir's rule`}
            </div>
          </div>
          {cs >= 6 && !daily.cheat ? (
            <button className="btn-tinted" onClick={() => setDaily({ cheat: true, clean: false })}>
              Use
            </button>
          ) : (
            <div className="dots" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <i key={i} className={i < cs ? "on" : ""} />
              ))}
            </div>
          )}
        </div>
      </Section>

      {/* Week */}
      <WeekStrip s={s} today={today} />

      {/* Insights */}
      {notes.length > 0 && (
        <Section title="Insights">
          {notes.map((n, i) => (
            <div key={i} className="row insight">
              <Tile icon={n.icon} tint={n.tint} size={28} />
              <span className="grow">{n.text}</span>
            </div>
          ))}
        </Section>
      )}

      {editing && <WorkoutEditor s={s} save={save} date={today} onClose={() => setEditing(false)} />}
      {sheet && <QuickSheet kind={sheet} s={s} save={save} today={today} onClose={() => setSheet(null)} />}
    </>
  );
}

function Stat({ value, label, tint }: { value: string; label: string; tint?: string }) {
  return (
    <div className="stat">
      <b style={tint ? { color: `var(${tint})` } : undefined}>{value}</b>
      <span>{label}</span>
    </div>
  );
}

function PlanRow({ it, onClick }: { it: PlanItem; onClick: () => void }) {
  return (
    <button className={`row plan-row ${it.status}`} onClick={onClick} disabled={!it.action}>
      <span className="plan-time">{timeLabel(it.time).replace(" ", " ")}</span>
      <Tile icon={it.icon} tint={it.status === "done" ? "--gray" : it.tint} size={30} />
      <div className="grow">
        <div className="plan-title">{it.title}</div>
        <div className="secondary small">{it.detail}</div>
        {it.progress !== undefined && it.status !== "done" && (
          <div className="mini-bar">
            <div style={{ width: `${it.progress * 100}%`, background: `var(${it.tint})` }} />
          </div>
        )}
      </div>
      <span className={`status ${it.status}`} aria-label={it.status}>
        {it.status === "done" ? <Icon name="check" size={14} stroke={3} /> : it.status === "missed" ? "!" : ""}
      </span>
    </button>
  );
}

function WeekStrip({ s, today }: { s: AppState; today: string }) {
  const ws = weekStart(today);
  const gym = new Set(gymDates(s));
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  return (
    <Section title="This week" footer="Ring = gym day · orange dot = protein hit · green dot = clean day">
      <div className="week">
        {days.map((d, i) => {
          const future = d > today;
          const p = proteinOn(s, d).protein >= s.settings.proteinTarget;
          const c = cleanState(s, d).clean;
          return (
            <div key={d} className={`wday ${d === today ? "today" : ""} ${future ? "future" : ""}`}>
              <span className="secondary small">{"MTWTFSS"[i]}</span>
              <span className={`wcircle ${gym.has(d) ? "gym" : ""}`}>{Number(d.slice(8))}</span>
              <span className="wdots">
                <i className={!future && p ? "o" : ""} />
                <i className={!future && c ? "g" : ""} />
              </span>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function QuickSheet({
  kind,
  s,
  save,
  today,
  onClose,
}: {
  kind: Exclude<SheetKind, null>;
  s: AppState;
  save: Save;
  today: string;
  onClose: () => void;
}) {
  const daily = s.daily[today] ?? {};
  const [a, setA] = useState(() =>
    kind === "weigh"
      ? String(s.weigh[today]?.weight ?? "")
      : kind === "sleep"
        ? String(daily.sleepHours ?? "")
        : kind === "steps"
          ? String(daily.steps ?? "")
          : "",
  );
  const [b, setB] = useState(() => (kind === "weigh" ? String(s.weigh[today]?.waist ?? "") : ""));
  const [bed, setBed] = useState(!!daily.bedBy11);
  const [clean, setClean] = useState(cleanState(s, today).clean);

  const titles = { weigh: "Weigh-in", sleep: "Last night's sleep", steps: "Steps today", clean: "Close the day" };

  const done = () => {
    const n = parseFloat(a);
    if (kind === "weigh") {
      if (!Number.isFinite(n) || n < 30 || n > 300) return;
      const w = parseFloat(b);
      save({ type: "weigh", date: today, value: { weight: n, ...(Number.isFinite(w) ? { waist: w } : {}) } });
    } else if (kind === "sleep") {
      save({ type: "daily", date: today, value: { ...daily, sleepHours: Number.isFinite(n) ? n : undefined, bedBy11: bed } });
    } else if (kind === "steps") {
      save({ type: "daily", date: today, value: { ...daily, steps: Number.isFinite(n) ? Math.round(n) : undefined } });
    } else {
      save({ type: "daily", date: today, value: { ...daily, clean, cheat: clean ? false : daily.cheat } });
    }
    onClose();
  };

  const { protein, kcal } = proteinOn(s, today);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet small-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grabber" />
        <div className="sheet-nav">
          <button className="text-btn" onClick={onClose}>
            Cancel
          </button>
          <b>{titles[kind]}</b>
          <button className="text-btn strong" onClick={done}>
            Done
          </button>
        </div>
        <div className="group">
          {kind === "weigh" && (
            <>
              <label className="row field">
                <span className="grow">Weight</span>
                <input autoFocus inputMode="decimal" placeholder="kg" value={a} onChange={(e) => setA(e.target.value)} />
              </label>
              <label className="row field">
                <span className="grow">Waist</span>
                <input inputMode="decimal" placeholder="cm (optional)" value={b} onChange={(e) => setB(e.target.value)} />
              </label>
            </>
          )}
          {kind === "sleep" && (
            <>
              <label className="row field">
                <span className="grow">Hours slept</span>
                <input autoFocus inputMode="decimal" placeholder="e.g. 7.5" value={a} onChange={(e) => setA(e.target.value)} />
              </label>
              <div className="row">
                <span className="grow">In bed by 11 PM</span>
                <Switch label="In bed by 11" checked={bed} onChange={setBed} />
              </div>
            </>
          )}
          {kind === "steps" && (
            <label className="row field">
              <span className="grow">Steps</span>
              <input autoFocus inputMode="numeric" placeholder={String(s.settings.stepsTarget)} value={a} onChange={(e) => setA(e.target.value)} />
            </label>
          )}
          {kind === "clean" && (
            <>
              <div className="row">
                <span className="grow secondary">Logged today</span>
                <span>
                  {protein} g protein · {kcal} kcal
                </span>
              </div>
              <div className="row">
                <span className="grow">Ate clean today</span>
                <Switch label="Ate clean" checked={clean} onChange={setClean} />
              </div>
            </>
          )}
        </div>
        <p className="section-foot">
          {kind === "steps" && "Copy the number from the Health app, or set up the automatic Shortcut (see README)."}
          {kind === "sleep" && "From the Health app or your watch. The Shortcut in the README can fill this in for you."}
          {kind === "weigh" && "Same time every Monday: after the toilet, before food or water."}
          {kind === "clean" && "Clean = no junk, no sweets, no fried food, within your calories."}
        </p>
      </div>
    </div>
  );
}
