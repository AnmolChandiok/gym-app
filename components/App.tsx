"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isoDate } from "@/lib/dates";
import type { AppState, PlanUpdate, Settings } from "@/lib/types";
import Today, { type PresenceView } from "./Today";
import dynamic from "next/dynamic";

// Only Today ships in the first download; the other tabs load in the background right after.
const loadLogs = () => import("./Logs");
const loadProgress = () => import("./Progress");
const loadCoach = () => import("./Coach");
const TabLoading = () => <div className="tab-loading" aria-busy="true" />;
const Logs = dynamic(loadLogs, { loading: TabLoading });
const Progress = dynamic(loadProgress, { loading: TabLoading });
const Coach = dynamic(loadCoach, { loading: TabLoading });
import Icon from "./Icon";
import { gymDecision, nowMinutes } from "@/lib/plan";
import { applyTheme, getTheme } from "@/lib/theme";
import { applyProgram } from "@/lib/program";
import { markSynced, toLog, unsyncedDrafts } from "@/lib/workout-draft";
import { distanceM, locationPermission, registerServiceWorker } from "@/lib/device";

export type SaveOp =
  | { type: "gym"; date: string; on: boolean }
  | { type: "food" | "workout" | "weigh" | "daily"; date: string; value: unknown }
  | { type: "settings"; value: Partial<Settings> };

/**
 * Save a change. Resolves true once the server has it.
 * keepalive: the request survives the page closing (used when Safari goes to the background).
 * quiet: no error toast and no reload on failure (the caller keeps its own copy and retries).
 */
export type Save = (op: SaveOp, opts?: { keepalive?: boolean; quiet?: boolean }) => Promise<boolean>;

const KEY_STORAGE = "gym-app-key";
const CACHE_STORAGE = "gym-app-last-state";

function readCache(): AppState | null {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE);
    return raw ? (JSON.parse(raw) as AppState) : null;
  } catch {
    return null;
  }
}
function writeCache(s: AppState) {
  try {
    localStorage.setItem(CACHE_STORAGE, JSON.stringify(s));
  } catch {}
}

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

type Tab = "today" | "logs" | "coach" | "progress";

export default function App() {
  const [key, setKey] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);
  keyRef.current = key;
  const [needKey, setNeedKey] = useState(false);
  const [storageMissing, setStorageMissing] = useState(false);
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [go, setGo] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanUpdate[]>([]);
  const [presence, setPresence] = useState<PresenceView | null>(null);
  const [plusOne, setPlusOne] = useState(0);
  const [compact, setCompact] = useState(false);

  // Keyboard: iPhone's keyboard covers fixed bottom sheets. Track how much of the screen it
  // takes (visualViewport) so sheets sit above it and the tab bar hides while typing.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const onResize = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty("--kb", `${kb}px`);
      root.classList.toggle("kb-open", kb > 80);
    };
    vv.addEventListener("resize", onResize);
    vv.addEventListener("scroll", onResize);
    onResize();
    return () => {
      vv.removeEventListener("resize", onResize);
      vv.removeEventListener("scroll", onResize);
    };
  }, []);

  // Auto-update: the Home Screen app can stay in memory for days. When it comes back to the
  // foreground (and every 10 minutes), check the live version and reload if it changed —
  // but never while a sheet is open or you're typing.
  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_BUILD_ID;
    if (!mine || mine === "dev") return;
    const check = async () => {
      try {
        const v = await fetch("/api/version", { cache: "no-store" }).then((r) => r.json());
        if (!v.build || v.build === mine) return;
        const busy = document.querySelector(".sheet, .viewer") || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName ?? "");
        if (busy) return; // try again next time
        location.reload();
      } catch {}
    };
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    const id = setInterval(check, 10 * 60_000);
    check();
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(id);
    };
  }, []);

  // iOS-style large title: a compact bar fades in once the big title scrolls away.
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 64);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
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
    let res: Response;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    try {
      res = await fetch("/api/state", { headers: { "x-app-key": k }, cache: "no-store", signal: ctrl.signal });
    } catch {
      // No signal or the server didn't answer: show the last data we had, if any.
      clearTimeout(timer);
      setOffline(true);
      setState((cur) => cur ?? (k ? readCache() : null));
      return;
    }
    clearTimeout(timer);
    setOffline(false);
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
    let j: { state: AppState; storageMissing?: boolean; plan?: PlanUpdate[] };
    try {
      j = await res.json();
    } catch {
      // A 200 that isn't JSON (e.g. a wifi login page): treat it as offline.
      setOffline(true);
      setState((cur) => cur ?? (k ? readCache() : null));
      return;
    }
    setState(j.state);
    writeCache(j.state);
    if (j.plan) setPlan(j.plan);
    setStorageMissing(Boolean(j.storageMissing));
    setNeedKey(false);
    setError(null);
  }, []);

  useEffect(() => {
    const k = readKey();
    setKey(k);
    // Show the last saved data at once; fresh numbers replace it a moment later.
    const cached = readCache();
    if (cached) setState((cur) => cur ?? cached);
    load(k);
    registerServiceWorker();
    applyTheme(getTheme());
    // A tapped notification opens /?go=food etc.
    const p = new URLSearchParams(location.search).get("go");
    if (p === "coach") {
      setTab("coach");
      history.replaceState(null, "", "/");
    } else if (p) {
      setGo(p);
      history.replaceState(null, "", "/");
    }
    const online = () => load(keyRef.current ?? readKey());
    window.addEventListener("online", online);
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "go" && e.data.go === "coach") setTab("coach");
      else if (e.data?.type === "go" && typeof e.data.go === "string") {
        setTab("today");
        setGo(e.data.go);
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => {
      window.removeEventListener("online", online);
      navigator.serviceWorker?.removeEventListener("message", onMsg);
    };
  }, [load]);

  // Gym presence: while the app is open and location is allowed, tell the server you're at
  // the gym. After 15 minutes there, the server logs the gym day (+1). Leaving before that cancels.
  const pingRef = useRef(0);
  const insideRef = useRef(false);
  const gymCountRef = useRef<number | null>(null);
  const st = state?.settings;
  // Only look for the gym when it matters: on gym days around your gym time (from 90 min before
  // to 4 hours after), or while a stay is already being counted. iPhone Home Screen apps can't
  // keep location permission between launches, so asking any other time just means a pop-up.
  const gymWindow = (() => {
    if (!state || !st) return false;
    if (presence?.atGym) return true;
    if (state.gym.includes(today) || !gymDecision(state, today).gym) return false;
    const [h, m] = st.gymTime.split(":").map(Number);
    const t = h * 60 + m;
    return now >= t - 90 && now <= t + 240;
  })();
  useEffect(() => {
    if (!st?.autoCheckin || !st.gymLat || key === null || !gymWindow) return;
    let ok = false;
    try {
      ok = localStorage.getItem("loc-ok") === "1";
    } catch {}
    if (!ok) return; // you haven't allowed location in the app yet — never prompt on our own
    let watch: number | null = null;
    let stopped = false;
    const ping = async (event: "here" | "leave") => {
      try {
        const r = await fetch("/api/presence", {
          method: "POST",
          headers: { "content-type": "application/json", "x-app-key": keyRef.current ?? "" },
          body: JSON.stringify({ event }),
        }).then((x) => x.json());
        if (stopped) return;
        setPresence({ atGym: !!r.atGym, minutesLeft: r.minutesLeft, alreadyLogged: r.alreadyLogged });
        if (r.logged) {
          setNotice(`+1 gym day 💪 ${r.gymDaysThisMonth ?? ""} this month`);
          load(keyRef.current ?? "");
        }
      } catch {
        // offline: try again on the next position update
      }
    };
    const onPos = (pos: GeolocationPosition) => {
      const d = distanceM(pos.coords.latitude, pos.coords.longitude, st.gymLat, st.gymLng);
      const slack = Math.min(pos.coords.accuracy, 100);
      const inside = d <= st.gymRadius + slack;
      const clearlyOut = d > st.gymRadius + slack + 150;
      const t = Date.now();
      if (inside && (!insideRef.current || t - pingRef.current > 60_000)) {
        insideRef.current = true;
        pingRef.current = t;
        ping("here");
      } else if (clearlyOut && insideRef.current) {
        insideRef.current = false;
        ping("leave");
      } else if (!inside) setPresence((p) => (p?.atGym ? p : { atGym: false }));
    };
    const startWatch = async () => {
      if ((await locationPermission()) === "denied" || stopped || document.visibilityState !== "visible") return;
      watch = navigator.geolocation.watchPosition(onPos, () => {}, { enableHighAccuracy: true, maximumAge: 30_000, timeout: 30_000 });
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        if (watch === null) startWatch();
      } else if (watch !== null) {
        navigator.geolocation.clearWatch(watch);
        watch = null;
      }
    };
    startWatch();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVis);
      if (watch !== null) navigator.geolocation.clearWatch(watch);
    };
  }, [st?.autoCheckin, st?.gymLat, st?.gymLng, st?.gymRadius, key, load, gymWindow]);

  // Home check (Focus reminders): in the evening, when the app opens or comes back, one location
  // reading says whether you're home. Only if you've already allowed location; never prompts.
  const homeWindow = (() => {
    if (!st?.focusOn || !st.homeLat || !st.focusNotify) return false;
    const [h, m] = st.focusFrom.split(":").map(Number);
    return now >= h * 60 + m - 60 || now < 3 * 60;
  })();
  useEffect(() => {
    if (!homeWindow || key === null || !st) return;
    let ok = false;
    try {
      ok = localStorage.getItem("loc-ok") === "1";
    } catch {}
    if (!ok) return;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 5 * 60_000) return;
      if ((await locationPermission()) === "denied") return;
      last = Date.now();
      try {
        const pos = await new Promise<GeolocationPosition>((res, rej) =>
          navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, maximumAge: 60_000, timeout: 15_000 }),
        );
        const d = distanceM(pos.coords.latitude, pos.coords.longitude, st.homeLat, st.homeLng);
        const slack = Math.min(pos.coords.accuracy, 80);
        const event = d <= st.homeRadius + slack ? "here" : d > st.homeRadius + slack + 300 ? "leave" : null;
        // A "leave" from the app only undoes an app sighting; a Shortcuts arrival needs a Shortcuts leave.
        if (!event || (event === "leave" && state?.home?.via !== "app")) return;
        if (event === "here" && state?.home?.atHome) return;
        await fetch("/api/presence", {
          method: "POST",
          headers: { "content-type": "application/json", "x-app-key": keyRef.current ?? "" },
          body: JSON.stringify({ place: "home", event, via: "app" }),
        });
        load(keyRef.current ?? "");
      } catch {}
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [homeWindow, key, st?.homeLat, st?.homeLng, st?.homeRadius, state?.home?.atHome, state?.home?.via]); // eslint-disable-line react-hooks/exhaustive-deps

  // Celebrate whenever the gym-day count goes up (check-in, automation or a logged workout).
  useEffect(() => {
    if (!state) return;
    const n = new Set([...state.gym, ...Object.keys(state.workout)]).size;
    if (gymCountRef.current !== null && n > gymCountRef.current) setPlusOne((x) => x + 1);
    gymCountRef.current = n;
  }, [state]);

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

  const saveRef = useRef<Save | null>(null);
  const save: Save = useCallback(
    async (op, opts) => {
      setState((s) => (s ? applyOp(s, op) : s));
      try {
        const res = await fetch("/api/save", {
          method: "POST",
          headers: { "content-type": "application/json", "x-app-key": key ?? "" },
          body: JSON.stringify(op),
          keepalive: !!opts?.keepalive,
        });
        if (!res.ok) throw new Error(String(res.status));
        return true;
      } catch {
        if (opts?.quiet) return false;
        setError("That change didn't save — you're offline or the server didn't answer. It'll reload when you're back online.");
        if (key !== null) load(key);
        return false;
      }
    },
    [key, load],
  );
  saveRef.current = save;

  useEffect(() => {
    if (state) writeCache(state);
  }, [state]);

  // Workouts saved on the phone but not on the server yet (no signal, app closed mid-save): send them.
  const draftsSent = useRef(false);
  useEffect(() => {
    if (!state || draftsSent.current || offline) return;
    draftsSent.current = true;
    for (const [date, d] of unsyncedDrafts()) {
      saveRef.current?.({ type: "workout", date, value: toLog(d) }, { quiet: true }).then((ok) => ok && markSynced(date, d.at));
    }
  }, [state, offline]);
  useEffect(() => {
    const again = () => (draftsSent.current = false);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  // Fetch the other tabs' code once Today is on screen, so switching tabs is instant.
  useEffect(() => {
    if (!state) return;
    const go = () => {
      loadLogs();
      loadCoach();
      loadProgress();
    };
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const id = ric ? ric(go) : window.setTimeout(go, 1200);
    return () => {
      if (!ric) clearTimeout(id);
    };
  }, [!!state]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // An imported program replaces Day A/B/C everywhere (no-op when it hasn't changed).
  if (state) applyProgram(state.program);

  if (!state)
    return offline || error ? (
      <div className="state-screen" role="alert">
        <span className="state-icon">
          <Icon name="offline" size={30} stroke={2.2} />
        </span>
        <h1>Can&apos;t reach your app</h1>
        <p>{offline ? "You're offline or the signal is weak. Your data is safe; it'll load when you're back online." : error}</p>
        <button className="btn-filled" onClick={() => load(key)}>
          <Icon name="refresh" size={18} stroke={2.4} /> Try again
        </button>
      </div>
    ) : (
      <div className="state-screen" aria-busy="true">
        <span className="state-icon pulse">
          <Icon name="dumbbell" size={30} stroke={2.4} />
        </span>
        <p>Loading your day…</p>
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
      {offline && (
        <button className="toast" onClick={() => load(key)}>
          <Icon name="offline" size={16} stroke={2.4} /> Offline — showing your last data. Tap to retry.
        </button>
      )}
      {error && !offline && (
        <button className="toast" onClick={() => setError(null)}>
          {error}
        </button>
      )}
      {notice && (
        <div className="toast good" role="status">
          {notice}
        </div>
      )}
      <div className={`navbar ${compact ? "show" : ""}`} aria-hidden={!compact}>
        <b>{tab === "today" ? "Today" : tab === "logs" ? "Logs" : tab === "coach" ? "Coach" : "Progress"}</b>
      </div>
      {plusOne > 0 && (
        <div key={plusOne} className="plus-one" aria-hidden="true">
          +1
        </div>
      )}
      <main key={tab} className="screen">
        {tab === "today" && (
          <Today
            s={state}
            save={save}
            today={today}
            now={now}
            go={go}
            appKey={key}
            presence={presence}
            plan={plan}
            onNotice={setNotice}
            onGoDone={() => setGo(null)}
            onProgress={() => setTab("progress")}
            onLogs={() => setTab("logs")}
          />
        )}
        {tab === "logs" && <Logs s={state} save={save} today={today} />}
        {tab === "coach" && <Coach s={state} save={save} today={today} appKey={key} />}
        {tab === "progress" && (
          <Progress
            s={state}
            save={save}
            today={today}
            appKey={key}
            plan={plan}
            onNotice={setNotice}
            onLogout={
              key
                ? () => {
                    try {
                      localStorage.removeItem(KEY_STORAGE);
                      localStorage.removeItem(CACHE_STORAGE);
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
            ["coach", "Coach", "sparkle"],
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
