"use client";

import { useState } from "react";
import { blockWeek, gymDates, latestWeight } from "@/lib/compute";
import { prettyDate } from "@/lib/dates";
import { BLOCK_RULES } from "@/lib/program";
import type { AppState, Settings } from "@/lib/types";
import type { Save } from "./App";

export default function Progress({
  s,
  save,
  today,
  onLogout,
}: {
  s: AppState;
  save: Save;
  today: string;
  onLogout?: () => void;
}) {
  const { settings } = s;
  const w = latestWeight(s);
  const lost = Math.round((settings.startWeight - w.weight) * 10) / 10;
  const toGo = Math.round((w.weight - settings.goalWeight) * 10) / 10;
  const pct = Math.max(0, Math.min(100, (lost / (settings.startWeight - settings.goalWeight)) * 100));

  const months = new Map<string, number>();
  for (const d of gymDates(s)) months.set(d.slice(0, 7), (months.get(d.slice(0, 7)) ?? 0) + 1);
  const monthRows = [...months.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 6);

  return (
    <>
      <header className="pagehead">
        <h1>Progress</h1>
      </header>

      <section className="card hero">
        <p className="muted small">
          {w.date ? `Last weigh-in ${prettyDate(w.date)}` : "Starting weight — log a weigh-in"}
        </p>
        <div className="heroline">
          <b>{w.weight}</b>
          <span className="muted"> → {settings.goalWeight} kg</span>
        </div>
        <p>
          <b>{toGo > 0 ? `${toGo} kg to go` : "Goal reached 🎉"}</b>
          <span className="muted"> · {lost >= 0 ? `${lost} kg down` : `${-lost} kg up`} from {settings.startWeight}</span>
        </p>
        <div className="bar">
          <div className="fill" style={{ width: `${pct}%` }} />
        </div>
        <WeightSpark s={s} />
      </section>

      <section className="card">
        <h2>Gym days by month</h2>
        <ul className="compact">
          {monthRows.map(([m, n]) => (
            <li key={m}>
              <span>
                {new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", {
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                })}
              </span>
              <b>{n}</b>
            </li>
          ))}
          {monthRows.length === 0 && <li className="muted">Nothing yet.</li>}
        </ul>
      </section>

      <section className="card">
        <h2>8-week block · week {blockWeek(s, today)}</h2>
        <ul className="rules">
          {BLOCK_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      <SettingsCard settings={settings} save={save} />

      {onLogout && (
        <button className="danger-link wide" onClick={onLogout}>
          Sign out on this device
        </button>
      )}
      <p className="muted small center">Your data is saved on your PC in .data/db.json. Back it up now and then.</p>
    </>
  );
}

function WeightSpark({ s }: { s: AppState }) {
  const pts = Object.entries(s.weigh)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, v]) => v.weight);
  if (pts.length < 2) return null;
  const W = 300;
  const H = 70;
  const min = Math.min(...pts, s.settings.goalWeight) - 1;
  const max = Math.max(...pts) + 1;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (v: number) => H - ((v - min) / (max - min)) * H;
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Weight trend">
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        points={pts.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
      />
    </svg>
  );
}

function SettingsCard({ settings, save }: { settings: Settings; save: Save }) {
  const [open, setOpen] = useState(false);
  const num = (k: keyof Settings) => (e: React.FocusEvent<HTMLInputElement>) => {
    const n = parseFloat(e.target.value);
    if (Number.isFinite(n) && n !== settings[k]) save({ type: "settings", value: { [k]: n } });
  };
  return (
    <section className="card">
      <button className="cardhead link plain" onClick={() => setOpen(!open)}>
        <h2>Settings</h2>
        <span className="muted">{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <div className="settings">
          <label>
            Block start (week 1)
            <input
              type="date"
              defaultValue={settings.programStart}
              onBlur={(e) => e.target.value && save({ type: "settings", value: { programStart: e.target.value } })}
            />
          </label>
          <label>
            Session mode
            <select
              value={settings.modeOverride}
              onChange={(e) => save({ type: "settings", value: { modeOverride: e.target.value as Settings["modeOverride"] } })}
            >
              <option value="auto">Auto (follow the 8-week block)</option>
              <option value="restart">Always restart</option>
              <option value="full">Always full</option>
              <option value="deload">Deload</option>
            </select>
          </label>
          <label>
            Start weight (kg)
            <input inputMode="decimal" defaultValue={settings.startWeight} onBlur={num("startWeight")} />
          </label>
          <label>
            Goal weight (kg)
            <input inputMode="decimal" defaultValue={settings.goalWeight} onBlur={num("goalWeight")} />
          </label>
          <label>
            Protein target (g)
            <input inputMode="numeric" defaultValue={settings.proteinTarget} onBlur={num("proteinTarget")} />
          </label>
          <label>
            Water target (L)
            <input inputMode="decimal" defaultValue={settings.waterTarget} onBlur={num("waterTarget")} />
          </label>
          <label>
            Steps target
            <input inputMode="numeric" defaultValue={settings.stepsTarget} onBlur={num("stepsTarget")} />
          </label>
        </div>
      )}
    </section>
  );
}
