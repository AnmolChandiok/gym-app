"use client";

import { useEffect, useState } from "react";
import {
  cleanState,
  cleanStreak,
  dayTitle,
  latestWeight,
  daysSinceGym,
  gymDates,
  gymDaysInMonth,
  gymDaysThisWeek,
  proteinOn,
  sessionPlan,
  suggest,
  weekStreak,
} from "@/lib/compute";
import { addDays } from "@/lib/dates";
import { QUICK_FOODS } from "@/lib/foods";
import { dailyPlan, gymDecision, insights, timeLabel, upNext, type Action, type PlanItem } from "@/lib/plan";
import { PROGRAM } from "@/lib/program";
import type { AppState, DailyLog, FoodEntry } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { ArrowBtn, BarChart, HatchBar, MiniRing, Pill, Section, Switch, Tile } from "./ui";
import WorkoutEditor from "./WorkoutEditor";

const uid = () => Math.random().toString(36).slice(2, 10);
const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

type SheetKind = "weigh" | "sleep" | "steps" | "clean" | null;

export default function Today({
  s,
  save,
  today,
  now,
  go,
  onGoDone,
  onProgress,
  onLogs,
}: {
  s: AppState;
  save: Save;
  today: string;
  now: number;
  go: string | null;
  onGoDone: () => void;
  onProgress: () => void;
  onLogs: () => void;
}) {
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

  // Opened from a notification: jump straight to the thing it was about.
  useEffect(() => {
    if (!go) return;
    if (go === "workout") setEditing(true);
    else if (go === "weigh") setSheet("weigh");
    else if (go === "close") setSheet("clean");
    else if (go === "food") setTimeout(() => document.getElementById("protein")?.scrollIntoView({ behavior: "smooth" }), 300);
    onGoDone();
  }, [go, onGoDone]);

  const [showDone, setShowDone] = useState(false);
  const [allNotes, setAllNotes] = useState(false);
  const isNew = gymDates(s).length === 0 && Object.keys(s.weigh).length === 0 && Object.keys(s.workout).length === 0;
  const next = upNext(items);
  const doneCount = items.filter((i) => i.status === "done").length;

  const [filter, setFilter] = useState<"all" | "food" | "training" | "recovery">("all");
  const groups: Record<string, string[]> = {
    food: ["breakfast", "lunch", "dinner", "water", "log"],
    training: ["gym", "recovery", "steps", "weigh"],
    recovery: ["sleep", "bed", "recovery", "water"],
  };
  const shown = filter === "all" ? items : items.filter((i) => groups[filter].includes(i.id));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const dateLabel = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric" });
  const exDone = logged ? Object.keys(logged.sets).length : 0;
  const exTotal = PROGRAM[plan.day].exercises.length;
  const water = daily.water ?? 0;
  const steps = daily.steps ?? 0;
  const pct = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);
  const nextFood = QUICK_FOODS.slice().sort((a, b) => b.protein / b.kcal - a.protein / a.kcal)[0];

  return (
    <>
      <header className="greet">
        <span className="avatar" aria-hidden="true">
          <Icon name="dumbbell" size={20} stroke={2.4} />
        </span>
        <div className="grow">
          <span className="greet-small">{greeting}</span>
          <b>
            {latestWeight(s).weight} → {st.goalWeight} kg
          </b>
        </div>
        <ArrowBtn label="See progress" light onClick={onProgress} />
      </header>

      <span className="date-pill">{dateLabel}</span>
      <h1 className="display">
        Today,
        <br />
        {gd.gym ? PROGRAM[plan.day].title : "Recovery"}
      </h1>
      <div className="meta-row">
        <LastDays s={s} today={today} />
        <span>
          <b>{since === null ? "No gym days yet" : since === 0 ? "Gym today" : `${since} day${since > 1 ? "s" : ""} since gym`}</b>
          <br />
          {gymDaysThisWeek(s, today)}/{st.gymPerWeek} this week · {gymDaysInMonth(s, today)} this month · {weekStreak(s, today, st.gymPerWeek)}w streak
        </span>
      </div>

      {isNew && (
        <section className="welcome">
          <div className="welcome-head">
            <Icon name="sparkle" size={18} stroke={2.2} />
            <b>Welcome — 3 quick steps</b>
          </div>
          <ol>
            <li>
              <button onClick={onLogs}>
                <span>Add your past Cult visits</span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
            <li>
              <button onClick={() => setSheet("weigh")}>
                <span>Log today&apos;s weight</span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
            <li>
              <button onClick={onProgress}>
                <span>Turn on reminders and gym check-in</span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
          </ol>
        </section>
      )}

      {since !== null && since >= 4 && !wentToday && (
        <div className="alert">
          <Icon name="warn" size={20} stroke={2.2} />
          <div>
            <b>{since} days without the gym</b>
            <p>Don&apos;t let the gap grow. A 30-minute restart session still counts.</p>
          </div>
        </div>
      )}

      {/* Do now */}
      <button className="now-card" onClick={() => run(next?.action)} disabled={!next?.action}>
        <div className="grow">
          <span className="now-label">
            {next ? (next.status === "now" ? "Do now" : `Next · ${timeLabel(next.time)}`) : "Day complete"}
          </span>
          <b className="now-title">{next ? next.title : "Everything's done"}</b>
          <span className="now-detail">{next ? next.detail : "Sleep by 11 and go again tomorrow."}</span>
        </div>
        <div className="now-ring">
          <MiniRing value={doneCount / items.length} size={52} stroke={7} />
          <span>
            {doneCount}/{items.length}
          </span>
        </div>
      </button>

      {/* Chips */}
      <div className="chips" role="tablist">
        {(
          [
            ["all", "All"],
            ["food", "Food"],
            ["training", "Training"],
            ["recovery", "Recovery"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>
            {l}
          </button>
        ))}
      </div>

      {/* Big cards */}
      <div className="cards-scroll">
        {(filter === "all" || filter === "food") && (
          <div className="bcard lime">
            <div className="bcard-head">
              <b>Protein</b>
              <ArrowBtn label="Add food" onClick={() => run({ kind: "food" })} />
            </div>
            <span className="bcard-sub">Your progress</span>
            <div className="bcard-big">
              {pct(protein / st.proteinTarget)}
              <small>%</small>
            </div>
            <HatchBar value={protein / st.proteinTarget} />
            <div className="bcard-foot">
              <button className="pill-btn" onClick={() => addFood(nextFood)} aria-label={`Add ${nextFood.name}`}>
                + {nextFood.label}
              </button>
              <span className="nowrap">
                {protein}/{st.proteinTarget} g
              </span>
            </div>
          </div>
        )}
        {(filter === "all" || filter === "training") && (
          <div className="bcard forest">
            <div className="bcard-head">
              <b>{gd.gym ? `Day ${plan.day}` : "Workout"}</b>
              <ArrowBtn label="Open workout" light onClick={() => setEditing(true)} />
            </div>
            <span className="bcard-sub">{gd.gym ? PROGRAM[plan.day].title : "Optional today"}</span>
            <div className="bcard-big">
              {exDone}
              <small>/{exTotal}</small>
            </div>
            <HatchBar value={exDone / exTotal} className="on-dark" />
            <div className="bcard-foot">
              <button className="pill-btn" onClick={() => setEditing(true)}>
                {logged ? "Edit" : "Start"}
              </button>
              <span>
                <Pill mode={plan.mode} />
              </span>
            </div>
          </div>
        )}
        {(filter === "all" || filter === "food" || filter === "recovery") && (
          <div className="bcard mint">
            <div className="bcard-head">
              <b>Water</b>
              <ArrowBtn label="Add half a litre" onClick={() => setDaily({ water: water + 0.5 })} />
            </div>
            <span className="bcard-sub">Your progress</span>
            <div className="bcard-big">
              {water}
              <small>/{st.waterTarget} L</small>
            </div>
            <HatchBar value={water / st.waterTarget} />
            <div className="bcard-foot">
              <button className="pill-btn" onClick={() => setDaily({ water: water + 0.5 })}>
                + 0.5 L
              </button>
              <button className="pill-btn ghost" onClick={() => setDaily({ water: Math.max(0, water - 0.5) })} aria-label="Remove half a litre">
                −
              </button>
            </div>
          </div>
        )}
        {(filter === "all" || filter === "training" || filter === "recovery") && (
          <div className="bcard peach">
            <div className="bcard-head">
              <b>Steps</b>
              <ArrowBtn label="Log steps" onClick={() => setSheet("steps")} />
            </div>
            <span className="bcard-sub">Your progress</span>
            <div className="bcard-big">
              {pct(steps / st.stepsTarget)}
              <small>%</small>
            </div>
            <HatchBar value={steps / st.stepsTarget} />
            <div className="bcard-foot">
              <button className="pill-btn" onClick={() => setSheet("steps")}>
                Log
              </button>
              <span className="nowrap">{steps.toLocaleString("en-IN")}</span>
            </div>
          </div>
        )}
      </div>

      {/* Plan */}
      <div className="cols">
      <div className="col">
      <Section title="Your day" footer="Ticks happen by themselves as you log. Tap a row to do it.">
        {shown.some((i) => i.status === "done") && (
          <button className="row done-toggle" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}>
            <span className="status done" aria-hidden="true">
              <Icon name="check" size={14} stroke={3} />
            </span>
            <span className="grow secondary">
              {shown.filter((i) => i.status === "done").length} done
            </span>
            <span className="secondary small">{showDone ? "Hide" : "Show"}</span>
            <Icon name="chevron" size={16} className={`chev ${showDone ? "rot" : ""}`} />
          </button>
        )}
        {shown
          .filter((it) => showDone || it.status !== "done")
          .map((it, i) => (
            <PlanRow key={it.id} it={it} i={i} onClick={() => run(it.action)} />
          ))}
      </Section>

      {notes.length > 0 && (
        <Section
          title="Insights"
          action={
            notes.length > 3 ? (
              <button className="text-btn small-btn" onClick={() => setAllNotes(!allNotes)}>
                {allNotes ? "Fewer" : `All ${notes.length}`}
              </button>
            ) : undefined
          }
        >
          {(allNotes ? notes : notes.slice(0, 3)).map((n, i) => (
            <div key={i} className="row insight">
              <Tile icon={n.icon} tint={n.tint} size={28} />
              <span className="grow">{n.text}</span>
            </div>
          ))}
        </Section>
      )}

      {/* Daily activities */}
      <div className="activities">
        <div className="act-head">
          <h2 className="display-sm">
            Daily
            <br />
            Activities
          </h2>
          <span className="secondary small">{new Date().toLocaleDateString("en-IN", { weekday: "long" })}</span>
        </div>
        <div className="act-stats">
          <div>
            <span className="secondary small">Calories</span>
            <b>
              {kcal.toLocaleString("en-IN")}
              <small> / {st.kcalTarget.toLocaleString("en-IN")}</small>
            </b>
          </div>
          <div className="right">
            <span className="secondary small">Steps</span>
            <b className="huge">{steps.toLocaleString("en-IN")}</b>
          </div>
        </div>
        <div className="tile-grid">
          <div className="stile light">
            <div className="stile-head">
              <span>
                <Icon name="scale" size={16} stroke={2.2} /> Weight
              </span>
              <ArrowBtn label="Log weigh-in" onClick={() => setSheet("weigh")} />
            </div>
            <div className="stile-big">
              {latestWeight(s).weight}
              <small>kg</small>
            </div>
            <span className="tag">{Math.round((latestWeight(s).weight - st.goalWeight) * 10) / 10} kg to go</span>
          </div>
          <div className="stile forest">
            <div className="stile-head">
              <span>
                <Icon name="check" size={16} stroke={2.4} /> Clean
              </span>
              <ArrowBtn label="Close the day" light onClick={() => setSheet("clean")} />
            </div>
            <div className="stile-big">
              {cs}
              <small>/6 days</small>
            </div>
            <span className="tag light">{daily.cheat ? "Cheat used" : cs >= 6 ? "Cheat unlocked" : clean.auto ? "Auto" : clean.clean ? "Clean today" : "Not clean"}</span>
          </div>
        </div>
        <WeekBars s={s} today={today} />
      </div>
      </div>
      <div className="col">

      {/* Workout */}
      <Section
        title={gd.gym ? "Workout" : "Recovery day"}
        action={
          <button className={`text-btn checkin-btn ${wentToday ? "green" : ""}`} onClick={() => save({ type: "gym", date: today, on: !wentToday })}>
            <Icon name={wentToday ? "check" : "pin"} size={15} stroke={2.4} /> {wentToday ? "Checked in" : "I'm at the gym"}
          </button>
        }
        footer={gd.gym ? plan.reason : `${gd.why}. Want to train anyway? Today's session is below.`}
      >
        <div className="row workout-head">
          <div className="grow">
            <b>{dayTitle(plan.day)}</b>
            <div className="secondary small">
              <Pill mode={plan.mode} /> {plan.sets} sets · week {plan.week} of 8
            </div>
          </div>
          <ArrowBtn label="Open workout" onClick={() => setEditing(true)} />
        </div>
        {PROGRAM[plan.day].exercises.map((ex) => {
          const sug = suggest(s, ex, plan, today);
          const done = logged?.sets[ex.id];
          const up = sug.last && sug.kg > Math.max(...sug.last.map((x) => x.kg));
          return (
            <div key={ex.id} className="row ex-row">
              <div className="grow">
                <div>{ex.name}</div>
                <div className="secondary small">
                  {done?.length ? <span className="green">✓ {ex.kind === "cardio" ? `${done[0].reps} min` : done.map((x) => `${x.kg}×${x.reps}`).join(" · ")}</span> : sug.note}
                </div>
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

      {/* Food */}
      <div id="protein" />
      <Section title="Add food" footer={protein < st.proteinTarget ? `${st.proteinTarget - protein} g protein to go. Custom foods: Logs → Food.` : "Protein target hit 💪"}>
        <div className="chip-scroll">
          {QUICK_FOODS.map((f) => (
            <button key={f.name} className="food-chip" onClick={() => addFood(f)}>
              <span className="food-icon">
                <Icon name={f.icon} size={24} stroke={1.9} />
              </span>
              <span className="food-name">{f.label}</span>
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
            <b>{f.protein} g</b>
            <button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => save({ type: "food", date: today, value: food.filter((x) => x.id !== f.id) })}>
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </Section>

      {/* Habits */}
      <Section title="Habits">
        <button className="row" onClick={() => setSheet("sleep")}>
          <Tile icon="moon" tint="--indigo" />
          <span className="grow">Last night</span>
          <span className="secondary">{daily.sleepHours ? `${daily.sleepHours} h${daily.bedBy11 ? " · by 11 ✓" : ""}` : "Add"}</span>
          <Icon name="chevron" size={16} className="chev" />
        </button>
        <label className="row">
          <Tile icon="check" tint="--green" />
          <span className="grow">
            Clean eating {clean.auto && <span className="secondary small">· auto{clean.clean ? " ✓" : ""}</span>}
          </span>
          <Switch label="Clean eating today" checked={clean.clean} onChange={(v) => setDaily({ clean: v, cheat: v ? false : daily.cheat })} />
        </label>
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

      </div>
      </div>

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

function PlanRow({ it, i, onClick }: { it: PlanItem; i: number; onClick: () => void }) {
  return (
    <button className={`row plan-row ${it.status}`} onClick={onClick} disabled={!it.action} style={{ "--i": i } as React.CSSProperties}>
      <Tile icon={it.icon} tint={it.status === "done" ? "--gray" : it.tint} size={34} />
      <div className="grow">
        <span className="plan-time">
          {timeLabel(it.time)}
          {it.status === "now" && <em> · now</em>}
          {it.status === "missed" && <em> · missed</em>}
        </span>
        <div className="plan-title">{it.title}</div>
        <div className="secondary small">{it.detail}</div>
        {it.progress !== undefined && it.status !== "done" && (
          <div className="mini-bar">
            <div style={{ width: `${it.progress * 100}%` }} />
          </div>
        )}
      </div>
      <span className={`status ${it.status}`} aria-label={it.status}>
        {it.status === "done" ? <Icon name="check" size={14} stroke={3} /> : it.status === "missed" ? "!" : ""}
      </span>
    </button>
  );
}

function LastDays({ s, today }: { s: AppState; today: string }) {
  const gym = new Set(gymDates(s));
  const days = [-2, -1, 0].map((n) => addDays(today, n));
  const label = days.map((d, i) => `${["2 days ago", "Yesterday", "Today"][i]}: ${gym.has(d) ? "gym" : "no gym"}`).join(", ");
  return (
    <span className="meta-dots" role="img" aria-label={label}>
      {days.map((d) => (
        <i key={d} className={gym.has(d) ? "on" : ""}>
          {new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }).slice(0, 2)}
        </i>
      ))}
    </span>
  );
}

function WeekBars({ s, today }: { s: AppState; today: string }) {
  const gym = new Set(gymDates(s));
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const dow = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
  const target = s.settings.proteinTarget;
  const vals = days.map((d) => proteinOn(s, d).protein);
  const max = Math.max(target * 1.15, ...vals);
  return (
    <div className="dark-card">
      <div className="dark-card-head">
        <span>
          <Icon name="fork" size={16} stroke={2.2} /> Protein · last 7 days
        </span>
        <span className="legend-pills">
          <i className="lp lime" /> Today <i className="lp white" /> Day
        </span>
      </div>
      <BarChart
        bars={days.map((d, i) => ({ value: vals[i], highlight: d === today, future: d > today }))}
        max={max}
        target={target}
        labels={[dow(days[0]), "Today"]}
      />
      <div className="week-gym">
        {days.map((d) => (
          <span key={d} className={`${gym.has(d) ? "on" : ""} ${d === today ? "today" : ""}`}>
            {dow(d).slice(0, 1)}
          </span>
        ))}
      </div>
      <p className="dark-note">Dashed line = {target} g target · lit letters = gym days</p>
    </div>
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
