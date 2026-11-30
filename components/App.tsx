"use client";

import { useCallback, useEffect, useState } from "react";
import { isoDate } from "@/lib/dates";
import type { AppState, Settings } from "@/lib/types";
import Today from "./Today";
import Logs from "./Logs";
import Progress from "./Progress";
import Icon from "./Icon";
import { nowMinutes } from "@/lib/plan";

export type SaveOp =
  | { type: "gym"; date: string; on: boolean }
  | { type: "food" | "workout" | "weigh" | "daily"; date: string; value: unknown }
  | { type: "settings"; value: Partial<Settings> };

export type Save = (op: SaveOp) => Promise<void>;

const KEY_STORAGE = "gym-app-key";

function readKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

function applyOp(s: AppState, op: SaveOp): AppState {
  if (op.type === "settings") return { ...s, settings: { ...s.settings, ...op.value } };
  if (op.type === "gym") {
    const gym = new Set(s.gym);
    if (op.on) gym.add(op.date);
    else gym.delete(op.date);
    return { ...s, gym: [...gym].sort() };
  }
  const coll = { ...(s[op.type] as Record<string, unknown>) };
  if (op.value == null) delete coll[op.date];
  else coll[op.date] = op.value;
  return { ...s, [op.type]: coll };
}

type Tab = "today" | "logs" | "progress";

export default function App() {
  const [key, setKey] = useState<string | null>(null);
  const [needKey, setNeedKey] = useState(false);
  const [storageMissing, setStorageMissing] = useState(false);
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [today, setToday] = useState(() => isoDate());
  const [now, setNow] = useState(() => nowMinutes());

  // Tick every minute so "Do now" and the plan statuses move on their own.
  useEffect(() => {
    const id = setInterval(() => {
      setNow(nowMinutes());
      setToday(isoDate());
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(async (k: string) => {
    const res = await fetch("/api/state", { headers: { "x-app-key": k }, cache: "no-store" });
    if (res.status === 401) {
      const j = await res.json().catch(() => ({}));
      setError(k ? (j.error ?? "Wrong password") : null);
      setNeedKey(true);
      return;
    }
    if (!res.ok) {
      setError("Couldn't load your data. Check your connection.");
      return;
    }
    const j = await res.json();
    setState(j.state);
    setStorageMissing(Boolean(j.storageMissing));
    setNeedKey(false);
    setError(null);
  }, []);

  useEffect(() => {
    const k = readKey();
    setKey(k);
    load(k);
  }, [load]);

  // Refresh when the app comes back to the foreground (e.g. after the Cult automation ran).
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible" && key !== null) {
        setToday(isoDate());
        setNow(nowMinutes());
        load(key);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [key, load]);

  const save: Save = useCallback(
    async (op) => {
      setState((s) => (s ? applyOp(s, op) : s));
      try {
        const res = await fetch("/api/save", {
          method: "POST",
          headers: { "content-type": "application/json", "x-app-key": key ?? "" },
          body: JSON.stringify(op),
        });
        if (!res.ok) throw new Error(String(res.status));
      } catch {
        setError("Didn't save — check your connection. Reloading…");
        if (key !== null) load(key);
      }
    },
    [key, load],
  );

  if (key === null) return null;

  if (needKey) {
    return (
      <KeyGate
        error={error}
        onSubmit={(k) => {
          try {
            localStorage.setItem(KEY_STORAGE, k);
          } catch {}
          setKey(k);
          load(k);
        }}
      />
    );
  }

  if (!state)
    return (
      <div className="loading">
        {error ? (
          <>
            {error}
            <br />
            <button className="link" onClick={() => load(key)}>
              Try again
            </button>
          </>
        ) : (
          "Loading…"
        )}
      </div>
    );

  return (
    <div className="app">
      {storageMissing && (
        <div className="toast">
          No database connected, so nothing can be saved. In Vercel open Storage → Create Database → Upstash Redis, connect it,
          then redeploy.
        </div>
      )}
      {error && (
        <div className="toast" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      <main>
        {tab === "today" && <Today s={state} save={save} today={today} now={now} onProgress={() => setTab("progress")} />}
        {tab === "logs" && <Logs s={state} save={save} today={today} />}
        {tab === "progress" && (
          <Progress
            s={state}
            save={save}
            today={today}
            onLogout={
              key
                ? () => {
                    try {
                      localStorage.removeItem(KEY_STORAGE);
                    } catch {}
                    setState(null);
                    setKey("");
                    setNeedKey(true);
                  }
                : undefined
            }
          />
        )}
      </main>
      <nav className="tabbar">
        {(
          [
            ["today", "Today", "home"],
            ["logs", "Logs", "list"],
            ["progress", "Progress", "chart"],
          ] as const
        ).map(([t, label, icon]) => (
          <button
            key={t}
            aria-label={label}
            aria-current={tab === t ? "page" : undefined}
            className={tab === t ? "active" : ""}
            onClick={() => {
              setTab(t);
              window.scrollTo({ top: 0 });
            }}
          >
            <Icon name={icon} size={22} stroke={tab === t ? 2.4 : 1.9} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function KeyGate({ error, onSubmit }: { error: string | null; onSubmit: (k: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="gate">
      <span className="gate-icon">
        <Icon name="dumbbell" size={34} stroke={2.4} />
      </span>
      <h1>Gym</h1>
      <p className="muted">Enter your password: the APP_KEY you set in .env.local on your PC, or in Vercel.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) onSubmit(v.trim());
        }}
      >
        <input
          type="password"
          autoComplete="current-password"
          placeholder="Password"
          value={v}
          onChange={(e) => setV(e.target.value)}
        />
        <button className="btn-filled" type="submit">
          Unlock
        </button>
      </form>
      {error && <p className="err">{error}</p>}
    </div>
  );
}
