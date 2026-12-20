"use client";

import { useEffect, useState } from "react";
import {
  currentPosition,
  disablePush,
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
import { Switch } from "./ui";
import { PhotoSection } from "./Photos";
import { SetupSection } from "./Setup";
import { NotifySection } from "./Notify";
import { AppearanceSection } from "./Appearance";
import { PlanUpdateRow } from "./Today";
import { avgDaily, blockWeek, cleanState, gymDates, latestWeight, proteinOn, weightTrend } from "@/lib/compute";
import { addDays, daysBetween, prettyDate, weekStart } from "@/lib/dates";
import { BLOCK_RULES } from "@/lib/program";
import type { AppState, PlanUpdate, Settings } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { DateField, RangeBars, Section, ThemeToggle, Tile } from "./ui";

export default function Progress({
  s,
  save,
  today,
  appKey,
  plan,
  onNotice,
  onLogout,
}: {
  s: AppState;
  save: Save;
  today: string;
  appKey: string;
  plan: PlanUpdate[];
  onNotice: (msg: string) => void;
  onLogout?: () => void;
}) {
  const st = s.settings;
  const w = latestWeight(s);
  const lost = Math.round((st.startWeight - w.weight) * 10) / 10;
  const toGo = Math.round((w.weight - st.goalWeight) * 10) / 10;
  const pct = Math.max(0, Math.min(100, (lost / (st.startWeight - st.goalWeight)) * 100));
  const tr = weightTrend(s, today);
  const needPerWeek = toGo > 0 ? toGo / Math.max(1, daysBetween(today, st.goalDate) / 7) : 0;

  const gym30 = gymDates(s).filter((d) => daysBetween(d, today) < 30 && d <= today).length;
  let clean30 = 0;
  for (let i = 0; i < 30; i++) if (cleanState(s, addDays(today, -i)).clean) clean30++;
  const p7 = avgDaily(s, today, 7, (d) => proteinOn(s, d).protein);
  const sl7 = avgDaily(s, today, 7, (d) => s.daily[d]?.sleepHours);
  const stp7 = avgDaily(s, today, 7, (d) => s.daily[d]?.steps);

  return (
    <>
      <header className="nav-large">
        <div className="grow">
          <p className="eyebrow">
            Goal · {st.goalWeight} kg by {new Date(`${st.goalDate}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" })}
          </p>
          <h1>Progress</h1>
          <p className="nav-sub">
            {toGo > 0 ? `${toGo} kg to go` : "Goal reached 🎉"} · {Math.round(pct)}% of the way
          </p>
        </div>
        <ThemeToggle />
      </header>

      <div className="journey">
        <h1 className="display light-text">
          Weight
          <br />
          Journey
        </h1>
        <div className="legend-chips">
          <span>
            <i className="lp white" /> Actual
          </span>
          <span>
            <i className="lp lime" /> Forecast to {new Date(`${st.goalDate}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" })}
          </span>
        </div>
        <div className="journey-num">
          <div>
            <span className="dim small">Now</span>
            <b>
              {w.weight}
              <small>kg</small>
            </b>
          </div>
          <div>
            <span className="dim small">Lost</span>
            <b>
              {lost >= 0 ? lost : `+${-lost}`}
              <small>kg</small>
            </b>
          </div>
          <div>
            <span className="dim small">To go</span>
            <b>
              {Math.max(0, toGo)}
              <small>kg</small>
            </b>
          </div>
        </div>
        <WeightChart s={s} today={today} />
        <div className="journey-bar">
          <div style={{ width: `${pct}%` }} />
        </div>
        <div className="dim small spread">
          <span>{st.startWeight} kg</span>
          <span>{Math.round(pct)}% there</span>
          <span>{st.goalWeight} kg</span>
        </div>
      </div>

      <div className="tile-grid">
        <div className="stile light">
          <div className="stile-head">
            <span>
              <Icon name="trend" size={16} stroke={2.2} /> Pace
            </span>
          </div>
          {tr ? (
            <div className="stile-big">
              {`${tr.perWeek <= 0 ? "−" : "+"}${Math.abs(tr.perWeek).toFixed(2)}`}
              <small>kg/wk</small>
            </div>
          ) : (
            <div className="stile-empty">
              <b>Not enough data yet</b>
              <span>Log 2 Monday weigh-ins to see your real pace.</span>
            </div>
          )}
          <span className="tag">{toGo > 0 ? `Need −${needPerWeek.toFixed(2)} kg/wk` : "Goal reached"}</span>
        </div>
        <div className="stile forest">
          <div className="stile-head">
            <span>
              <Icon name="dumbbell" size={16} stroke={2.2} /> Gym
            </span>
          </div>
          <div className="stile-big">
            {gym30}
            <small>/30 days</small>
          </div>
          <span className="tag light">Target ≈ {Math.round((st.gymPerWeek * 30) / 7)}</span>
        </div>
      </div>

      <div className="green-card">
        <div className="dark-card-head">
          <span>
            <Icon name="chart" size={16} stroke={2.2} /> Your last 7 days vs target
          </span>
        </div>
        <RangeBars
          rows={[
            { label: "Protein", sub: p7 ? `${Math.round(p7)} / ${st.proteinTarget} g` : "no data", value: (p7 ?? 0) / st.proteinTarget, color: "--lime" },
            { label: "Sleep", sub: sl7 ? `${sl7.toFixed(1)} / 8 h` : "no data", value: (sl7 ?? 0) / 8, color: "--mint" },
            { label: "Steps", sub: stp7 ? `${(stp7 / 1000).toFixed(1)}k / ${(st.stepsTarget / 1000).toFixed(0)}k` : "no data", value: (stp7 ?? 0) / st.stepsTarget, color: "--peach" },
            { label: "Clean", sub: `${clean30} / 30 days`, value: clean30 / 30, color: "--white" },
          ]}
        />
      </div>

      <GymHeatmap s={s} today={today} />

      <Section title={`8-week block · week ${blockWeek(s, today)}`}>
        {BLOCK_RULES.map((r, i) => (
          <div key={i} className="row rule">
            <span className="rule-no">{i + 1}</span>
            <span className="grow small">{r}</span>
          </div>
        ))}
      </Section>

      <PhotoSection s={s} appKey={appKey} onNotice={onNotice} />

      <Section title="Plan updates" footer="Everything you and Claude agree on in chat, newest first. New targets apply automatically.">
        {plan.length === 0 && <div className="row secondary">No updates yet.</div>}
        {plan.map((u) => (
          <PlanUpdateRow key={u.id} u={u} />
        ))}
      </Section>

      <PhoneAccess s={s} save={save} appKey={appKey} onNotice={onNotice} />

      <NotifySection s={s} save={save} appKey={appKey} />

      <SetupSection onNotice={onNotice} appKey={appKey} />

      <AppearanceSection />

      <SettingsSection settings={st} save={save} />

      {onLogout && (
        <Section>
          <button className="row btn-plain red" onClick={onLogout}>
            Sign out on this device
          </button>
        </Section>
      )}
      <p className="empty small">Your data is saved on your app's server, so every device you sign in on shows the same thing.</p>
    </>
  );
}

function BigStat({ icon, tint, label, value, unit, sub }: { icon: Parameters<typeof Tile>[0]["icon"]; tint: string; label: string; value: string; unit: string; sub?: string }) {
  return (
    <div className="bigstat">
      <div className="bigstat-head" style={{ color: `var(${tint})` }}>
        <Icon name={icon} size={15} stroke={2.4} /> {label}
      </div>
      <div className="bigstat-val">
        {value} <span>{unit}</span>
      </div>
      {sub && <div className="secondary small">{sub}</div>}
    </div>
  );
}

/** Weigh-ins plus three "what if" lines to the goal date: pattern repeats, half consistent, fully consistent. */
function WeightChart({ s, today }: { s: AppState; today: string }) {
  const st = s.settings;
  const pts = Object.entries(s.weigh)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([d, v]) => ({ d, w: v.weight }));
  const last = pts.at(-1) ?? { d: today, w: st.startWeight };
  const start = pts[0]?.d ?? today;
  const end = st.goalDate;
  const span = Math.max(1, daysBetween(start, end));
  const scenarios = [
    { label: "Pattern repeats", w: 130, cls: "sc-bad" },
    { label: "Half consistent", w: 120, cls: "sc-mid" },
    { label: "Fully consistent", w: st.goalWeight, cls: "sc-good" },
  ];
  const ys = [...pts.map((p) => p.w), st.startWeight, ...scenarios.map((x) => x.w)];
  const yMin = Math.floor(Math.min(...ys) - 2);
  const yMax = Math.ceil(Math.max(...ys) + 2);
  const W = 340;
  const H = 180;
  const L = 30;
  const R = 8;
  const T = 10;
  const B = 22;
  const x = (d: string) => L + (daysBetween(start, d) / span) * (W - L - R);
  const y = (v: number) => T + ((yMax - v) / (yMax - yMin)) * (H - T - B);
  const ticks = [yMin + 2, Math.round((yMin + yMax) / 2), yMax - 2];
  const endLabel = new Date(`${end}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
  const startLabel = new Date(`${start}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Weight chart with forecast to goal date">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
            <text x={L - 6} y={y(t) + 3.5} className="axis" textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        <text x={L} y={H - 6} className="axis">
          {startLabel}
        </text>
        <text x={W - R} y={H - 6} className="axis" textAnchor="end">
          {endLabel}
        </text>
        {scenarios.map((sc) => (
          <line key={sc.label} x1={x(last.d)} y1={y(last.w)} x2={x(end)} y2={y(sc.w)} className={`scenario ${sc.cls}`} />
        ))}
        {pts.length > 1 && <polyline className="actual" points={pts.map((p) => `${x(p.d)},${y(p.w)}`).join(" ")} />}
        {pts.map((p) => (
          <circle key={p.d} cx={x(p.d)} cy={y(p.w)} r={pts.length > 20 ? 1.8 : 3} className="dot" />
        ))}
        <circle cx={x(last.d)} cy={y(last.w)} r={5} className="dot-last" />
      </svg>
      <div className="legend">
        <span>
          <i className="lg actual-lg" /> Actual
        </span>
        {scenarios.map((sc) => (
          <span key={sc.label}>
            <i className={`lg ${sc.cls}`} /> {sc.label} · {sc.w}
          </span>
        ))}
      </div>
    </div>
  );
}

function GymHeatmap({ s, today }: { s: AppState; today: string }) {
  const gym = new Set(gymDates(s));
  const startW = addDays(weekStart(today), -7 * 15);
  const weeks = Array.from({ length: 16 }, (_, i) => addDays(startW, i * 7));
  return (
    <Section title="Last 16 weeks" footer="Each column is a week, Monday at the top. Filled = gym day.">
      <div className="heat">
        {weeks.map((ws) => (
          <div key={ws} className="heat-col">
            {Array.from({ length: 7 }, (_, i) => {
              const d = addDays(ws, i);
              return <i key={d} className={`${gym.has(d) ? "on" : ""} ${d > today ? "future" : ""}`} title={d} />;
            })}
          </div>
        ))}
      </div>
    </Section>
  );
}

function SettingsSection({ settings, save }: { settings: Settings; save: Save }) {
  const [open, setOpen] = useState(false);
  const num = (k: keyof Settings) => (e: React.FocusEvent<HTMLInputElement>) => {
    const n = parseFloat(e.target.value);
    if (Number.isFinite(n) && n !== settings[k]) save({ type: "settings", value: { [k]: n } });
  };
  const fields: [keyof Settings, string, string][] = [
    ["startWeight", "Start weight", "kg"],
    ["goalWeight", "Goal weight", "kg"],
    ["proteinTarget", "Protein", "g / day"],
    ["kcalTarget", "Calories", "kcal / day"],
    ["waterTarget", "Water", "L / day"],
    ["stepsTarget", "Steps", "/ day"],
    ["gymPerWeek", "Gym days", "/ week"],
  ];
  return (
    <Section>
      <button className="row" onClick={() => setOpen(!open)}>
        <Tile icon="gear" tint="--gray" />
        <span className="grow">Settings</span>
        <Icon name="chevron" size={16} className={`chev ${open ? "rot" : ""}`} />
      </button>
      {open && (
        <>
          <label className="row field">
            <span className="grow">Block start (week 1)</span>
            <DateField label="Block start" value={settings.programStart} onChange={(v) => save({ type: "settings", value: { programStart: v } })} />
          </label>
          <label className="row field">
            <span className="grow">Goal date</span>
            <DateField label="Goal date" value={settings.goalDate} onChange={(v) => save({ type: "settings", value: { goalDate: v } })} />
          </label>
          <label className="row field">
            <span className="grow">Gym time</span>
            <input type="time" defaultValue={settings.gymTime} onBlur={(e) => e.target.value && save({ type: "settings", value: { gymTime: e.target.value } })} />
          </label>
          <label className="row field">
            <span className="grow">Session mode</span>
            <select value={settings.modeOverride} onChange={(e) => save({ type: "settings", value: { modeOverride: e.target.value as Settings["modeOverride"] } })}>
              <option value="auto">Auto</option>
              <option value="restart">Restart</option>
              <option value="full">Full</option>
              <option value="deload">Deload</option>
            </select>
          </label>
          {fields.map(([k, label, unit]) => (
            <label key={k} className="row field">
              <span className="grow">{label}</span>
              <input inputMode="decimal" defaultValue={String(settings[k])} onBlur={num(k)} />
              <span className="secondary small unit">{unit}</span>
            </label>
          ))}
        </>
      )}
    </Section>
  );
}

/** Location (gym check-in) and notifications (reminders), with clear next steps when blocked. */
function PhoneAccess({ s, save, appKey, onNotice }: { s: AppState; save: Save; appKey: string; onNotice: (m: string) => void }) {
  const st = s.settings;
  const [locPerm, setLocPerm] = useState<Perm>("prompt");
  const [notifPerm, setNotifPerm] = useState<Perm>("prompt");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState<"loc" | "push" | "test" | null>(null);
  const [msg, setMsg] = useState<{ kind: "loc" | "push"; text: string } | null>(null);
  const [standalone, setStandalone] = useState(true);
  const gymSet = !!st.gymLat;

  useEffect(() => {
    locationPermission().then(setLocPerm);
    setNotifPerm(notificationPermission());
    hasPushSubscription().then(setSubscribed);
    setStandalone(isStandalone() || !isIOS());
  }, []);

  const saveSpot = async () => {
    setBusy("loc");
    setMsg(null);
    try {
      const pos = await currentPosition();
      try {
        localStorage.setItem("loc-ok", "1");
      } catch {}
      await save({
        type: "settings",
        value: { gymLat: Math.round(pos.coords.latitude * 1e6) / 1e6, gymLng: Math.round(pos.coords.longitude * 1e6) / 1e6, autoCheckin: true },
      });
      setLocPerm("granted");
      onNotice(`📍 Gym spot saved (accurate to about ${Math.round(pos.coords.accuracy)} m). Auto check-in is on.`);
    } catch (e) {
      setMsg({ kind: "loc", text: locationError(e) });
      locationPermission().then(setLocPerm);
    } finally {
      setBusy(null);
    }
  };

  const turnOnPush = async () => {
    setBusy("push");
    setMsg(null);
    try {
      const r = await enablePush(appKey);
      setNotifPerm(notificationPermission());
      if (r.ok) {
        setSubscribed(true);
        await save({ type: "settings", value: { reminders: true } });
        onNotice("🔔 Reminders are on for this phone.");
      } else setMsg({ kind: "push", text: r.reason });
    } catch {
      setMsg({ kind: "push", text: "Couldn't turn on reminders. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  };

  const turnOffPush = async () => {
    setBusy("push");
    await disablePush(appKey); // only this phone; other phones keep their reminders
    setSubscribed(false);
    setBusy(null);
  };

  const sendTest = async () => {
    setBusy("test");
    try {
      const r = await fetch("/api/push/test", { method: "POST", headers: { "x-app-key": appKey } }).then((x) => x.json());
      onNotice(r.sent ? "Test sent — it should arrive in a few seconds." : "No phone received it. Turn reminders off and on again.");
    } catch {
      onNotice("Couldn't send the test. Check your connection.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      title="Phone access"
      footer="Location is used only while the app is open: 15 minutes within the gym spot logs a gym day (+1). With the app closed, set up “Auto check-in at Cult” below. Your location is never stored. What you get and when: see Notifications below."
    >
      <div className="row access-row">
        <Tile icon="location" tint="--green" size={34} />
        <div className="grow">
          <div>Gym check-in by location</div>
          <div className="secondary small">
            {locPerm === "denied"
              ? "Location is blocked for this app"
              : gymSet
                ? `Cult Rajouri Garden (J4W8+CR) · 15 min within ${st.gymRadius} m logs the day`
                : "Save your gym's spot while you're there"}
          </div>
        </div>
        {gymSet && (
          <Switch label="Auto check-in" checked={st.autoCheckin} onChange={(v) => save({ type: "settings", value: { autoCheckin: v } })} />
        )}
      </div>
      <div className="row">
        <button className="btn-tinted wide-btn" onClick={saveSpot} disabled={busy === "loc"}>
          {busy === "loc" ? "Finding you…" : gymSet ? "I'm at the gym — update spot" : "I'm at the gym — save this spot"}
        </button>
      </div>
      {msg?.kind === "loc" && (
        <div className="row inline-msg" role="alert">
          {msg.text}
        </div>
      )}

      <div className="row access-row">
        <Tile icon="bell" tint="--orange" size={34} />
        <div className="grow">
          <div>Reminders</div>
          <div className="secondary small">
            {!pushSupported() && !standalone
              ? "Add to Home Screen first (Share → Add to Home Screen)"
              : notifPerm === "denied"
                ? "Notifications are blocked for this app"
                : subscribed && st.reminders
                  ? "On for this phone"
                  : "Off"}
          </div>
        </div>
        {subscribed && st.reminders ? (
          <Switch label="Reminders" checked onChange={() => turnOffPush()} />
        ) : null}
      </div>
      <div className="row">
        {subscribed && st.reminders ? (
          <button className="btn-tinted wide-btn" onClick={sendTest} disabled={busy === "test"}>
            {busy === "test" ? "Sending…" : "Send a test notification"}
          </button>
        ) : (
          <button className="btn-tinted wide-btn" onClick={turnOnPush} disabled={busy === "push"}>
            {busy === "push" ? "Asking…" : "Turn on reminders"}
          </button>
        )}
      </div>
      {msg?.kind === "push" && (
        <div className="row inline-msg" role="alert">
          {msg.text}
        </div>
      )}
    </Section>
  );
}
