"use client";

import FocusCard from "./Focus";
import NarkandaCard from "./Narkanda";
import { useEffect, useRef, useState } from "react";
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
import { addDays, prettyDate } from "@/lib/dates";
import {
  currentPosition,
  enablePush,
  hasPushSubscription,
  isIOS,
  isStandalone,
  locationError,
  locationPermission,
  notificationPermission,
  pushSupported,
  type Perm,
} from "@/lib/device";
import { QUICK_FOODS } from "@/lib/foods";
import { dailyPlan, gymDecision, insights, timeLabel, upNext, type Action, type PlanItem } from "@/lib/plan";
import { dayOf } from "@/lib/program";
import { fmtMonth, goalView, upcoming } from "@/lib/upcoming";
import type { AppState, DailyLog, FoodEntry, PlanUpdate } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { uploadPhoto } from "./Photos";
import { ArrowBtn, BarChart, HatchBar, MiniRing, Pill, Section, Switch, ThemeToggle, Tile, useSheetDrag } from "./ui";
import WorkoutEditor from "./WorkoutEditor";

const uid = () => Math.random().toString(36).slice(2, 10);
const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

type SheetKind = "weigh" | "sleep" | "steps" | "clean" | null;
type CustomKind = "food" | "water" | null;

/** Hold for half a second to open a custom amount; a normal tap still does the quick action. */
function useLongPress(onLong: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: () => {
      fired.current = false;
      clear();
      timer.current = setTimeout(() => {
        fired.current = true;
        navigator.vibrate?.(10);
        onLong();
      }, 480);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // Swallow the click that follows a long press.
    onClickCapture: (e: React.MouseEvent) => {
      if (fired.current) {
        e.stopPropagation();
        e.preventDefault();
        fired.current = false;
      }
    },
  };
}

export interface PresenceView {
  atGym: boolean;
  minutesLeft?: number;
  alreadyLogged?: boolean;
}

export default function Today({
  s,
  save,
  today,
  now,
  go,
  appKey,
  presence,
  plan: planUpdates,
  onGoDone,
  onProgress,
  onLogs,
  onNotice,
}: {
  s: AppState;
  save: Save;
  today: string;
  now: number;
  go: string | null;
  appKey: string;
  presence: PresenceView | null;
  plan: PlanUpdate[];
  onGoDone: () => void;
  onProgress: () => void;
  onLogs: () => void;
  onNotice: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [custom, setCustom] = useState<CustomKind>(null);
  const holdFood = useLongPress(() => setCustom("food"));
  const holdWater = useLongPress(() => setCustom("water"));
  const holdSteps = useLongPress(() => setSheet("steps"));
  const [showDone, setShowDone] = useState(false);
  const [allNotes, setAllNotes] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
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
  const next = upNext(items);
  const doneCount = items.filter((i) => i.status === "done").length;
  const isNew = gymDates(s).length === 0 && Object.keys(s.weigh).length === 0 && Object.keys(s.workout).length === 0;
  const water = daily.water ?? 0;
  const steps = daily.steps ?? 0;
  const exDone = logged ? Object.keys(logged.sets).length : 0;
  const exTotal = dayOf(plan.day).exercises.length;
  const pct = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);
  const goal = goalView(s, today);
  const soon = upcoming(s, today);
  const goalPct = Math.max(0, Math.min(1, (goal.start - goal.now) / Math.max(0.1, goal.start - goal.goal)));

  const addFood = (f: Omit<FoodEntry, "id">) => {
    save({ type: "food", date: today, value: [...food, { ...f, id: uid(), t: clock() }] });
  };
  const byName = (n: string) => QUICK_FOODS.find((f) => f.name === n)!;

  const run = (a?: Action) => {
    if (!a) return;
    if (a.kind === "workout") setEditing(true);
    else if (a.kind === "water") setDaily({ water: water + 0.5 });
    else if (a.kind === "food") document.getElementById("protein")?.scrollIntoView({ behavior: "smooth", block: "start" });
    else if (a.kind === "checkin") save({ type: "gym", date: today, on: true });
    else if (a.kind === "task") {
      const done = new Set(daily.tasks ?? []);
      if (done.has(a.id)) done.delete(a.id);
      else done.add(a.id);
      setDaily({ tasks: [...done] });
    }
    else setSheet(a.kind);
  };

  // Opened from a notification: jump straight to the thing it was about.
  useEffect(() => {
    if (!go) return;
    if (go === "workout") setEditing(true);
    else if (go === "weigh") setSheet("weigh");
    else if (go === "close") setSheet("clean");
    else if (go === "narkanda") setTimeout(() => document.getElementById("narkanda")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    else if (go === "focus") setTimeout(() => document.getElementById("focus")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
    else if (go === "food") setTimeout(() => document.getElementById("protein")?.scrollIntoView({ behavior: "smooth" }), 300);
    onGoDone();
  }, [go, onGoDone]);

  const onPhoto = async (f?: File) => {
    if (!f) return;
    setPhotoBusy(true);
    try {
      const r = await uploadPhoto(f, appKey, latestWeight(s).weight);
      onNotice(`📸 Progress photo saved · ${r.originalKb} KB → ${r.savedKb} KB`);
    } catch (e) {
      onNotice(`Couldn't save the photo: ${(e as Error).message}`);
    } finally {
      setPhotoBusy(false);
      if (photoInput.current) photoInput.current.value = "";
    }
  };

  const subtitle = `${gd.gym ? `${dayTitle(plan.day)}` : "Recovery day"} · ${
    since === null ? "no gym days yet" : since === 0 ? "gym today ✓" : `${since} day${since > 1 ? "s" : ""} since gym`
  }`;

  return (
    <>
      {/* ---------- Large title ---------- */}
      <header className="nav-large">
        <div className="grow">
          <p className="eyebrow">{new Date(`${today}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p>
          <h1>Today</h1>
          <p className="nav-sub">{subtitle}</p>
        </div>
        <ThemeToggle />
        <button className="goal-ring-btn" onClick={onProgress} aria-label={`Progress: ${Math.round(goalPct * 100)}% of the way to ${goal.goal} kg`}>
          <MiniRing value={goalPct} size={48} stroke={6} />
          <span>{Math.round(goalPct * 100)}%</span>
        </button>
      </header>

      <PermissionCard appKey={appKey} save={save} onNotice={onNotice} />

      {st.narkandaOn !== false && <NarkandaCard s={s} today={today} appKey={appKey} />}

      {presence?.atGym && !wentToday && (
        <div className="presence" role="status">
          <span className="presence-dot" aria-hidden="true" />
          <div className="grow">
            <b>At Cult Rajouri Garden</b>
            <span>
              {presence.minutesLeft ? `Gym day logs itself in ${presence.minutesLeft} min` : "Logging your gym day…"}
            </span>
          </div>
          <button className="pill-btn" onClick={() => save({ type: "gym", date: today, on: true })}>
            Log now
          </button>
        </div>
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

      {/* ---------- Glance + quick entry ---------- */}
      <div className="glance">
        <div className="gtile lime">
          <div className="gtile-head">
            <span>
              Protein
              <button className="more-btn" aria-label="Custom food or amount" onClick={() => setCustom("food")}>
                •••
              </button>
            </span>
            <b>
              {protein}
              <small>/{st.proteinTarget}g</small>
            </b>
          </div>
          <HatchBar value={protein / st.proteinTarget} />
          <div className="gtile-actions">
            <button className="pill-btn" {...holdFood} onClick={() => addFood(byName("Whey scoop"))} aria-label="Add a whey scoop, 24 grams. Hold for a custom amount">
              + Whey
            </button>
            <button className="pill-btn" {...holdFood} onClick={() => addFood(byName("3 eggs"))} aria-label="Add 3 eggs, 18 grams. Hold for a custom amount">
              + Eggs
            </button>
          </div>
        </div>
        <div className="gtile forest">
          <div className="gtile-head">
            <span>{gd.gym ? `Day ${plan.day}` : "Workout"}</span>
            <b>
              {exDone}
              <small>/{exTotal}</small>
            </b>
          </div>
          <HatchBar value={exDone / exTotal} className="on-dark" />
          <div className="gtile-actions">
            <button className="pill-btn" onClick={() => setEditing(true)}>
              {logged ? "Edit" : "Start"}
            </button>
            <button
              className={`pill-btn ghost-dark ${wentToday ? "on" : ""}`}
              onClick={() => save({ type: "gym", date: today, on: !wentToday })}
              aria-pressed={wentToday}
            >
              {wentToday ? "✓ Gym" : "Check in"}
            </button>
          </div>
        </div>
        <div className="gtile mint">
          <div className="gtile-head">
            <span>
              Water
              <button className="more-btn" aria-label="Custom water amount" onClick={() => setCustom("water")}>
                •••
              </button>
            </span>
            <b>
              {water}
              <small>/{st.waterTarget}L</small>
            </b>
          </div>
          <HatchBar value={water / st.waterTarget} />
          <div className="gtile-actions">
            <button className="pill-btn" {...holdWater} onClick={() => setDaily({ water: water + 0.5 })} aria-label="Add half a litre. Hold for a custom amount">
              + 0.5 L
            </button>
            <button className="pill-btn ghost" onClick={() => setDaily({ water: Math.max(0, water - 0.5) })} aria-label="Remove half a litre">
              −
            </button>
          </div>
        </div>
        <div className="gtile peach">
          <div className="gtile-head">
            <span>
              Steps
              <button className="more-btn" aria-label="Set exact steps" onClick={() => setSheet("steps")}>
                •••
              </button>
            </span>
            <b>
              {steps >= 1000 ? `${(steps / 1000).toFixed(1)}k` : steps}
              <small>/{st.stepsTarget / 1000}k</small>
            </b>
          </div>
          <HatchBar value={steps / st.stepsTarget} />
          <div className="gtile-actions">
            <button className="pill-btn" {...holdSteps} onClick={() => setSheet("steps")}>
              Log steps
            </button>
          </div>
        </div>
      </div>

      <FocusCard s={s} save={save} appKey={appKey} onNotice={onNotice} />

      <div className="day-status" role="radiogroup" aria-label="How did you eat today?">
        <span className="day-status-label">Today&apos;s eating</span>
        <div className="day-status-btns">
          <button
            role="radio"
            aria-checked={!daily.cheat && clean.clean && !clean.auto}
            className={!daily.cheat && clean.clean ? `on clean ${clean.auto ? "auto" : ""}` : ""}
            onClick={() => setDaily({ clean: true, cheat: false })}
          >
            <Icon name="check" size={15} stroke={2.6} /> Clean
          </button>
          <button
            role="radio"
            aria-checked={!daily.cheat && daily.clean === false}
            className={!daily.cheat && daily.clean === false ? "on off" : ""}
            onClick={() => setDaily({ clean: false, cheat: false })}
          >
            <Icon name="x" size={15} stroke={2.6} /> Off plan
          </button>
          <button
            role="radio"
            aria-checked={!!daily.cheat}
            className={daily.cheat ? "on cheat" : cs >= 6 ? "unlocked" : ""}
            onClick={() => setDaily({ cheat: !daily.cheat, clean: false })}
            aria-label={`Cheat meal${cs >= 6 ? ", unlocked" : `, ${cs} of 6 clean days`}`}
          >
            <Icon name={cs >= 6 || daily.cheat ? "flame" : "lock"} size={15} stroke={2.4} /> Cheat{cs < 6 && !daily.cheat ? ` ${cs}/6` : ""}
          </button>
        </div>
      </div>

      <div className="quick" role="toolbar" aria-label="Quick log">
        <button onClick={() => run({ kind: "food" })}>
          <span>
            <Icon name="fork" size={20} />
          </span>
          Food
        </button>
        <button onClick={() => setSheet("weigh")}>
          <span>
            <Icon name="scale" size={20} />
          </span>
          Weigh-in
        </button>
        <button onClick={() => photoInput.current?.click()} disabled={photoBusy}>
          <span>
            <Icon name="sparkle" size={20} />
          </span>
          {photoBusy ? "Saving…" : "Photo"}
        </button>
        <button onClick={() => setSheet("sleep")}>
          <span>
            <Icon name="moon" size={20} />
          </span>
          Sleep
        </button>
        <button onClick={() => setSheet("clean")}>
          <span>
            <Icon name="check" size={20} />
          </span>
          Close day
        </button>
      </div>
      <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />

      {/* ---------- Do now ---------- */}
      <button className="now-card" onClick={() => run(next?.action)} disabled={!next?.action}>
        <div className="grow">
          <span className="now-label">{next ? (next.status === "now" ? "Do now" : `Next · ${timeLabel(next.time)}`) : "Day complete"}</span>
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

      {isNew && (
        <section className="welcome">
          <div className="welcome-head">
            <Icon name="sparkle" size={18} stroke={2.2} />
            <b>Get set up</b>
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
              <button onClick={() => photoInput.current?.click()}>
                <span>Take a before photo</span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
          </ol>
        </section>
      )}

      <div className="cols">
        <div className="col">
          {/* ---------- Today ---------- */}
          <Section title="To do today" footer="Ticks happen by themselves as you log. Tap a row to do it.">
            {items.some((i) => i.status === "done") && (
              <button className="row done-toggle" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}>
                <span className="status done" aria-hidden="true">
                  <Icon name="check" size={14} stroke={3} />
                </span>
                <span className="grow secondary">{items.filter((i) => i.status === "done").length} done</span>
                <span className="secondary small">{showDone ? "Hide" : "Show"}</span>
                <Icon name="chevron" size={16} className={`chev ${showDone ? "rot" : ""}`} />
              </button>
            )}
            {items
              .filter((it) => showDone || it.status !== "done")
              .map((it, i) => (
                <PlanRow key={it.id} it={it} i={i} onClick={() => run(it.action)} />
              ))}
          </Section>

          {/* ---------- Upcoming ---------- */}
          <Section title="Upcoming" footer="If you follow the plan. Gym days spread out to hit 3 a week with rest in between.">
            {soon.length === 0 && <div className="row secondary">Nothing planned this week.</div>}
            {soon.map((u, i) => (
              <div key={`${u.date}-${u.title}`} className="row up-row" style={{ "--i": i } as React.CSSProperties}>
                <span className="up-date">
                  <b>{new Date(`${u.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}</b>
                  <span>{Number(u.date.slice(8))}</span>
                </span>
                <Tile icon={u.icon} tint={u.tint} size={30} />
                <div className="grow">
                  <div className="plan-title">{u.title}</div>
                  <div className="secondary small">{u.detail}</div>
                </div>
              </div>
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
        </div>

        <div className="col">
          {/* ---------- Goal ---------- */}
          <Section title="Goal">
            <button className="row goal-row" onClick={onProgress}>
              <div className="grow">
                <div className="goal-line">
                  <b>{goal.now}</b>
                  <span className="secondary">→ {goal.goal} kg by {fmtMonth(goal.goalDate)}</span>
                </div>
                <div className="goal-track" aria-hidden="true">
                  <div style={{ width: `${goalPct * 100}%` }} />
                </div>
              </div>
              <Icon name="chevron" size={16} className="chev" />
            </button>
            <div className="row goal-stats">
              <div>
                <span className="secondary small">Your pace</span>
                <b>{goal.pacePerWeek === null ? "—" : `${goal.pacePerWeek <= 0 ? "−" : "+"}${Math.abs(goal.pacePerWeek).toFixed(2)}`}</b>
                <small className="secondary">kg/week</small>
              </div>
              <div>
                <span className="secondary small">Needed</span>
                <b>−{goal.needPerWeek.toFixed(2)}</b>
                <small className="secondary">kg/week</small>
              </div>
              <div>
                <span className="secondary small">Next: {goal.nextMilestone} kg</span>
                <b>{goal.milestoneDate ? fmtMonth(goal.milestoneDate) : "—"}</b>
                <small className="secondary">at your pace</small>
              </div>
            </div>
            <div className={`row goal-revised ${goal.onTrack ? "ok" : goal.onTrack === false ? "warn" : ""}`}>
              <Tile icon="trend" tint={goal.onTrack ? "--green" : "--orange"} size={28} />
              <span className="grow">
                <b>Revised goal · </b>
                {goal.revised}
              </span>
            </div>
          </Section>

          {/* ---------- Plan updates ---------- */}
          <Section
            title="Plan updates"
            action={
              planUpdates.length > 2 ? (
                <button className="text-btn small-btn" onClick={onProgress}>
                  All {planUpdates.length}
                </button>
              ) : undefined
            }
            footer="Changes you and Claude agree on in chat appear here, and any new targets apply automatically."
          >
            {planUpdates.length === 0 && <div className="row secondary">No updates yet.</div>}
            {planUpdates.slice(0, 2).map((u) => (
              <PlanUpdateRow key={u.id} u={u} />
            ))}
          </Section>

          {/* ---------- Workout ---------- */}
          <Section
            title={gd.gym ? "Workout" : "Recovery day"}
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
            {dayOf(plan.day).exercises.map((ex) => {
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

          {/* ---------- Food ---------- */}
          <div id="protein" />
          <Section title="Food" footer={`${kcal.toLocaleString("en-IN")} of ${st.kcalTarget.toLocaleString("en-IN")} kcal · ${protein < st.proteinTarget ? `${st.proteinTarget - protein} g protein to go` : "protein target hit 💪"}. Custom foods: Logs → Food.`}>
            <div className="chip-scroll">
              {QUICK_FOODS.map((f) => (
                <button key={f.name} className="food-chip" onClick={() => addFood(f)} aria-label={`Add ${f.name}, ${f.protein} grams protein`}>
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

          {/* ---------- Habits ---------- */}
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

          <WeekBars s={s} today={today} />
          <p className="week-meta secondary small">
            {gymDaysThisWeek(s, today)}/{st.gymPerWeek} gym days this week · {gymDaysInMonth(s, today)} this month · {weekStreak(s, today, st.gymPerWeek)}-week streak
          </p>
        </div>
      </div>

      {editing && <WorkoutEditor s={s} save={save} date={today} onClose={() => setEditing(false)} />}
      {sheet && <QuickSheet kind={sheet} s={s} save={save} today={today} onClose={() => setSheet(null)} />}
      {custom && (
        <CustomSheet
          kind={custom}
          water={water}
          onAddFood={(f) => addFood(f)}
          onSetWater={(v) => setDaily({ water: v })}
          onClose={() => setCustom(null)}
        />
      )}
    </>
  );
}

/** Custom numbers: any food with its protein and calories, or any amount of water. */
function CustomSheet({
  kind,
  water,
  onAddFood,
  onSetWater,
  onClose,
}: {
  kind: "food" | "water";
  water: number;
  onAddFood: (f: Omit<FoodEntry, "id">) => void;
  onSetWater: (litres: number) => void;
  onClose: () => void;
}) {
  const drag = useSheetDrag(onClose);
  const [name, setName] = useState("");
  const [g, setG] = useState("");
  const [kcal, setKcal] = useState("");
  const [ml, setMl] = useState("");
  const done = () => {
    if (kind === "food") {
      const p = parseFloat(g);
      if (!Number.isFinite(p) || p < 0) return;
      onAddFood({ name: name.trim() || `Custom · ${p} g protein`, protein: Math.round(p), kcal: Math.round(parseFloat(kcal) || 0) });
    } else {
      const l = parseFloat(ml);
      if (!Number.isFinite(l)) return;
      onSetWater(Math.max(0, Math.round((water + l) * 100) / 100));
    }
    onClose();
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet small-sheet" ref={drag.ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" {...drag.handle} />
        <div className="sheet-nav" {...drag.handle}>
          <button className="text-btn" onClick={onClose}>
            Cancel
          </button>
          <b>{kind === "food" ? "Custom food" : "Custom water"}</b>
          <button className="text-btn strong" onClick={done}>
            Add
          </button>
        </div>
        {kind === "food" ? (
          <div className="group">
            <label className="row field">
              <span className="grow">Food</span>
              <input autoFocus placeholder="e.g. Chicken 150 g" value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="next" />
            </label>
            <label className="row field">
              <span className="grow">Protein</span>
              <input inputMode="decimal" placeholder="g" value={g} onChange={(e) => setG(e.target.value)} />
            </label>
            <label className="row field">
              <span className="grow">Calories</span>
              <input inputMode="numeric" placeholder="kcal (optional)" value={kcal} onChange={(e) => setKcal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && done()} />
            </label>
          </div>
        ) : (
          <>
            <div className="group">
              <label className="row field">
                <span className="grow">Add</span>
                <input autoFocus inputMode="decimal" placeholder="litres, e.g. 0.75 (−0.25 to remove)" value={ml} onChange={(e) => setMl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && done()} />
              </label>
            </div>
            <div className="preset-row">
              {[0.25, 0.75, 1].map((v) => (
                <button key={v} className="pill-btn" onClick={() => setMl(String(v))}>
                  +{v} L
                </button>
              ))}
            </div>
          </>
        )}
        <p className="section-foot">{kind === "food" ? "Anything not in the quick list. Saved under today's food." : `Now ${water} L today.`}</p>
      </div>
    </div>
  );
}

export function PlanUpdateRow({ u }: { u: PlanUpdate }) {
  const [open, setOpen] = useState(false);
  const long = u.body.length > 140;
  return (
    <div className="row plan-update">
      <Tile icon={u.kind === "goal" ? "trend" : u.kind === "rule" ? "lock" : "note"} tint={u.kind === "goal" ? "--green" : "--orange"} size={30} />
      <div className="grow">
        <span className="plan-time">{prettyDate(u.date)}</span>
        <div className="plan-title">{u.title}</div>
        <p className={`plan-body ${open || !long ? "" : "clamp"}`}>{u.body}</p>
        {long && (
          <button className="text-btn small-btn" onClick={() => setOpen(!open)}>
            {open ? "Less" : "More"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Asks for notifications and location in context, with a clear next step when blocked. */
function PermissionCard({ appKey, save, onNotice }: { appKey: string; save: Save; onNotice: (m: string) => void }) {
  const [loc, setLoc] = useState<Perm | null>(null);
  const [notif, setNotif] = useState<Perm | null>(null);
  const [subbed, setSubbed] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    locationPermission().then((p) => setLoc(p === "granted" || localStorage.getItem("loc-ok") === "1" ? "granted" : p));
    setNotif(notificationPermission());
    hasPushSubscription().then(setSubbed);
    try {
      setHidden(localStorage.getItem("perm-card-hidden") === new Date().toDateString());
    } catch {}
  }, []);
  if (loc === null || notif === null || hidden) return null;
  const needHome = isIOS() && !isStandalone();
  const notifOk = notif === "granted" && subbed;
  const locOk = loc === "granted";
  if (notifOk && locOk) return null;

  const askNotif = async () => {
    setBusy("n");
    setMsg(null);
    const r = await enablePush(appKey).catch(() => ({ ok: false as const, reason: "Couldn't turn on reminders. Try again." }));
    setNotif(notificationPermission());
    if (r.ok) {
      setSubbed(true);
      await save({ type: "settings", value: { reminders: true } });
      onNotice("🔔 Reminders are on.");
    } else setMsg(r.reason);
    setBusy(null);
  };
  const askLoc = async () => {
    setBusy("l");
    setMsg(null);
    try {
      await currentPosition();
      setLoc("granted");
      try {
        localStorage.setItem("loc-ok", "1");
      } catch {}
      await save({ type: "settings", value: { autoCheckin: true } });
      onNotice("📍 Location on. Stay 15 min at Cult and your gym day logs itself.");
    } catch (e) {
      setMsg(locationError(e));
      locationPermission().then(setLoc);
    }
    setBusy(null);
  };

  return (
    <section className="perm-card" aria-label="Allow access">
      <div className="perm-head">
        <b>Let the app do the work</b>
        <button
          className="icon-btn"
          aria-label="Hide for today"
          onClick={() => {
            try {
              localStorage.setItem("perm-card-hidden", new Date().toDateString());
            } catch {}
            setHidden(true);
          }}
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      {!notifOk && (
        <div className="perm-row">
          <Tile icon="bell" tint="--orange" size={34} />
          <div className="grow">
            <div>Notifications</div>
            <div className="secondary small">
              {needHome || !pushSupported()
                ? "Open the app from your Home Screen to allow (Share → Add to Home Screen)"
                : notif === "denied"
                  ? "Blocked — Settings → Notifications → Gym → Allow"
                  : "Breakfast, gym day and end-of-day nudges"}
            </div>
          </div>
          {!needHome && pushSupported() && notif !== "denied" && (
            <button className="btn-tinted" onClick={askNotif} disabled={busy === "n"}>
              {busy === "n" ? "…" : "Allow"}
            </button>
          )}
        </div>
      )}
      {!locOk && (
        <div className="perm-row">
          <Tile icon="location" tint="--green" size={34} />
          <div className="grow">
            <div>Location</div>
            <div className="secondary small">
              {loc === "denied" ? "Blocked — Settings → Privacy → Location Services → Safari Websites" : "15 min at Cult logs your gym day (+1)"}
            </div>
          </div>
          {loc !== "denied" && (
            <button className="btn-tinted" onClick={askLoc} disabled={busy === "l"}>
              {busy === "l" ? "…" : "Allow"}
            </button>
          )}
        </div>
      )}
      {msg && (
        <p className="perm-msg" role="alert">
          {msg}
        </p>
      )}
    </section>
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
  const drag = useSheetDrag(onClose);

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
      <div className="sheet small-sheet" ref={drag.ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" {...drag.handle} />
        <div className="sheet-nav" {...drag.handle}>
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
