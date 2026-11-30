// Browser-only preview: the real app UI with an in-page fake server and sample data.
import { createRoot } from "react-dom/client";
import App from "@/components/App";
import { addDays, isoDate } from "@/lib/dates";
import { DEFAULT_SETTINGS, type AppState } from "@/lib/types";

const STORE = "gym-preview-state-v1";
const today = isoDate();

function sample(): AppState {
  const s: AppState = { gym: [], food: {}, workout: {}, weigh: {}, daily: {}, settings: { ...DEFAULT_SETTINGS, programStart: addDays(today, -21) } };
  const weights: [number, number][] = [[63, 139.7], [49, 138.2], [35, 136.9], [21, 135.1], [14, 134.4], [7, 133.6], [0, 133]];
  for (const [n, w] of weights) s.weigh[addDays(today, -n)] = { weight: w, waist: Math.round((124 + n / 10) * 10) / 10 };
  const sets = {
    A: { leg_press: [[60, 12], [60, 12], [60, 12]], chest_press: [[30, 10], [30, 9], [30, 8]], shoulder_press: [[20, 10], [20, 9]], pushdown: [[15, 15], [15, 15], [15, 15]], incline_walk: [[0, 20]] },
    B: { lat_pulldown: [[35, 12], [35, 12], [35, 11]], cable_row: [[35, 10], [35, 10]], ham_curl: [[25, 12], [25, 12], [25, 12]], face_pull: [[10, 15], [10, 14]], cycle: [[0, 20]] },
    C: { box_squat: [[10, 10], [10, 10]], chest_row: [[30, 12], [30, 12], [30, 12]], incline_db: [[12, 10], [12, 9]], glute_bridge: [[30, 12], [30, 12]], cross_trainer: [[0, 15]] },
  } as const;
  const sessions: [number, "A" | "B" | "C"][] = [[20, "A"], [18, "B"], [16, "C"], [13, "A"], [11, "B"], [8, "C"], [6, "A"], [3, "B"]];
  for (const [n, day] of sessions) {
    const S: Record<string, { kg: number; reps: number }[]> = {};
    for (const [k, v] of Object.entries(sets[day]) as [string, readonly (readonly [number, number])[]][]) S[k] = v.map(([kg, reps]) => ({ kg, reps }));
    s.workout[addDays(today, -n)] = { day, mode: "full", sets: S, pain: n === 6 ? { knee: true } : {} };
  }
  for (let n = 1; n <= 10; n++) {
    const d = addDays(today, -n);
    s.food[d] = [
      { id: `a${n}`, name: "3 eggs", protein: 18, kcal: 215 },
      { id: `b${n}`, name: "Whey scoop", protein: 24, kcal: 120 },
      { id: `c${n}`, name: "Paneer 100 g", protein: 18, kcal: 265 },
      { id: `d${n}`, name: "Chole 1 katori", protein: 9, kcal: 210 },
      { id: `e${n}`, name: "Dal + rice", protein: 14, kcal: 450 },
      ...(n % 3 ? [{ id: `f${n}`, name: "Soya chunks 50 g", protein: 26, kcal: 172 }] : []),
    ];
    s.daily[d] = { steps: 5000 + ((n * 1371) % 5000), sleepHours: 6 + (n % 4) * 0.5, bedBy11: n % 2 === 1, water: 3 + (n % 3) * 0.5 };
  }
  s.food[today] = [
    { id: "t1", name: "3 eggs", protein: 18, kcal: 215, t: "08:10" },
    { id: "t2", name: "Whey scoop", protein: 24, kcal: 120, t: "08:15" },
  ];
  s.daily[today] = { water: 1.5, steps: 4210, sleepHours: 6.8, bedBy11: true };
  return s;
}

let state: AppState = sample();
try {
  const saved = localStorage.getItem(STORE);
  if (saved) {
    const j = JSON.parse(saved);
    if (j.day === today) state = j.state;
  }
} catch {}
const persist = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify({ day: today, state }));
  } catch {}
};

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("/api/state")) return json({ state });
  if (url.startsWith("/api/save")) {
    const op = JSON.parse(String(init?.body ?? "{}"));
    if (op.type === "settings") state = { ...state, settings: { ...state.settings, ...op.value } };
    else if (op.type === "gym") {
      const g = new Set(state.gym);
      if (op.on) g.add(op.date);
      else g.delete(op.date);
      state = { ...state, gym: [...g].sort() };
    } else {
      const coll = { ...(state as unknown as Record<string, Record<string, unknown>>)[op.type] };
      if (op.value == null) delete coll[op.date];
      else coll[op.date] = op.value;
      state = { ...state, [op.type]: coll };
    }
    persist();
    return json({ ok: true });
  }
  return realFetch(input, init);
};

// The preview frame never shows dialogs: confirm() would always say no.
window.confirm = () => true;
window.alert = () => {};

createRoot(document.getElementById("root")!).render(<App />);
