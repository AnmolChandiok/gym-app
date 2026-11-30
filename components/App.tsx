"use client";

import { useCallback, useEffect, useState } from "react";
import { isoDate } from "@/lib/dates";
import type { AppState, Settings } from "@/lib/types";
import Today from "./Today";
import Logs from "./Logs";
import Progress from "./Progress";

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
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [memWarning, setMemWarning] = useState(false);
  const [tab, setTab] = useState<Tab>("today");
  const [today, setToday] = useState(() => isoDate());

  const load = useCallback(async (k: string) => {
    const res = await fetch("/api/state", { headers: { "x-app-key": k }, cache: "no-store" });
    if (res.status === 401) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Wrong key");
      setKey("");
      return;
    }
    if (!res.ok) {
      setError("Couldn't load your data. Check your connection.");
      return;
    }
    const j = await res.json();
    setState(j.state);
    setMemWarning(Boolean(j.usingMemory));
    setError(null);
  }, []);

  useEffect(() => {
    const k = readKey();
    setKey(k);
    if (k) load(k);
  }, [load]);

  // Refresh when the app comes back to the foreground (e.g. after the Cult automation ran).
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible" && key) {
        setToday(isoDate());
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
        if (key) load(key);
      }
    },
    [key, load],
  );

  if (key === null) return null;

  if (!key || (!state && error)) {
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

  if (!state) return <div className="loading">Loading…</div>;

  return (
    <div className="app">
      {memWarning && (
        <div className="banner warn">
          No database connected — data will be lost on restart. Connect Upstash Redis in Vercel → Storage.
        </div>
      )}
      {error && (
        <div className="banner warn" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      <main>
        {tab === "today" && <Today s={state} save={save} today={today} />}
        {tab === "logs" && <Logs s={state} save={save} today={today} />}
        {tab === "progress" && (
          <Progress
            s={state}
            save={save}
            today={today}
            onLogout={() => {
              try {
                localStorage.removeItem(KEY_STORAGE);
              } catch {}
              setState(null);
              setKey("");
            }}
          />
        )}
      </main>
      <nav className="tabbar">
        {(
          [
            ["today", "Today", "🏠"],
            ["logs", "Logs", "📝"],
            ["progress", "Progress", "📈"],
          ] as const
        ).map(([t, label, icon]) => (
          <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
            <span className="tabicon">{icon}</span>
            {label}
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
      <h1>🏋️ Gym</h1>
      <p className="muted">Enter your private access key (the APP_KEY you set in Vercel).</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) onSubmit(v.trim());
        }}
      >
        <input
          type="password"
          autoComplete="current-password"
          placeholder="Access key"
          value={v}
          onChange={(e) => setV(e.target.value)}
        />
        <button className="primary" type="submit">
          Unlock
        </button>
      </form>
      {error && <p className="err">{error}</p>}
    </div>
  );
}
