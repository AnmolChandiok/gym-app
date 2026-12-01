"use client";

import { useState } from "react";
import Icon from "./Icon";
import { Section } from "./ui";

const SLOTS: [string, string][] = [
  ["aiGymAM", "AI gym push · morning"],
  ["aiGymPM", "AI gym push · evening"],
  ["aiMid", "AI check-in · midday"],
  ["morning", "Wake-up"],
  ["breakfast", "Breakfast protein"],
  ["water", "Water"],
  ["gap", "Gym gap"],
  ["lunch", "Lunch protein"],
  ["walk", "Walk"],
  ["gym", "Gym time"],
  ["dinner", "Dinner protein"],
  ["close", "Close the day"],
  ["sleep", "Sleep"],
  ["plusone", "+1 gym day"],
  ["focusArrive", "Focus · got home"],
  ["focusEvening", "Focus · evening"],
  ["focusLate", "Focus · late night"],
  ["focusNight", "Focus · bedtime"],
];
const SPICE = ["", "Firm", "Brutal", "Savage"];
const SPICE_SUB = ["", "Strict coach, no swearing", "Honest friend who roasts you, mild slang", "Painful to read. Then a fire."];

/** Dashboard → Gemini writes your notifications: on/off, how hard it hits, and a live preview. */
export default function AiNotify({
  appKey,
  on,
  spice,
  ready,
  onToast,
  onChanged,
}: {
  appKey: string;
  on: boolean;
  spice: number;
  ready: boolean;
  onToast: (m: string) => void;
  onChanged: () => void;
}) {
  const [slot, setSlot] = useState("gym");
  const [busy, setBusy] = useState<string | null>(null);
  const [pv, setPv] = useState<{ original: { title: string; body: string }; ai: { title: string; body: string; model: string } | null } | null>(null);
  const headers = { "content-type": "application/json", "x-app-key": appKey };

  const saveSetting = async (value: Record<string, unknown>) => {
    setBusy("save");
    const r = await fetch("/api/save", { method: "POST", headers, body: JSON.stringify({ type: "settings", value }) }).catch(() => null);
    setBusy(null);
    if (!r?.ok) return onToast("Couldn't save. Try again.");
    onChanged();
  };
  const preview = async () => {
    setBusy("preview");
    try {
      const j = await fetch("/api/notify/ai", { method: "POST", headers, body: JSON.stringify({ slot, spice }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setPv(j);
      if (!j.ai) onToast("Gemini didn't answer in time. The normal message would be sent instead.");
    } catch (e) {
      onToast((e as Error).message || "Preview failed.");
    } finally {
      setBusy(null);
    }
  };
  const sendIt = async () => {
    if (!pv?.ai) return;
    setBusy("send");
    const r = await fetch("/api/push/send", { method: "POST", headers, body: JSON.stringify({ title: pv.ai.title, body: pv.ai.body }) })
      .then((x) => x.json())
      .catch(() => ({}));
    setBusy(null);
    onToast(r.sent ? `Sent to ${r.sent} phone${r.sent > 1 ? "s" : ""} ✓` : r.error || "No phone received it.");
    if (r.sent) onChanged();
  };

  return (
    <Section
      title="Gemini writes your notifications"
      footer={
        ready
          ? "When a notification is due, Gemini rewrites it with today's real numbers, avoiding anything it sent recently. If Gemini is slow or down, the normal message goes out, so you never miss a reminder."
          : "Add GEMINI_API_KEY in Vercel to switch this on."
      }
    >
      <label className="row">
        <div className="grow">
          <div>Fresh, brutal notifications</div>
          <div className="secondary small">{on ? "On: every reminder is written new, for today" : "Off: messages come from the built-in library"}</div>
        </div>
        <input type="checkbox" role="switch" className="switch" aria-label="Gemini writes notifications" checked={on} disabled={!ready || busy !== null} onChange={(e) => saveSetting({ aiNotify: e.target.checked })} />
      </label>
      <div className="row ai-spice" role="radiogroup" aria-label="How hard it hits">
        {[1, 2, 3].map((n) => (
          <button key={n} role="radio" aria-checked={spice === n} className={`ai-spice-btn ${spice === n ? "on" : ""}`} disabled={busy !== null} onClick={() => saveSetting({ aiSpice: n })}>
            <b>{"🌶️".repeat(n)}</b>
            <span>{SPICE[n]}</span>
          </button>
        ))}
      </div>
      <div className="row secondary small">{SPICE_SUB[spice] ?? ""}</div>
      <div className="row ai-try">
        <select value={slot} onChange={(e) => setSlot(e.target.value)} aria-label="Which notification">
          {SLOTS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn-tinted" onClick={preview} disabled={!ready || busy !== null}>
          {busy === "preview" ? "Writing…" : pv ? "Another one" : "Preview"}
        </button>
      </div>
      {pv && (
        <div className="ai-preview">
          {pv.ai && (
            <div className="ai-notif">
              <span className="ai-notif-app">
                <Icon name="dumbbell" size={14} stroke={2.4} /> GYM · now
              </span>
              <b>{pv.ai.title}</b>
              <p>{pv.ai.body}</p>
            </div>
          )}
          <div className="secondary small">
            Built-in version: <i>{pv.original.title} — {pv.original.body}</i>
          </div>
          {pv.ai && (
            <button className="text-btn small-btn" onClick={sendIt} disabled={busy !== null}>
              {busy === "send" ? "Sending…" : "Send this one to my phone"}
            </button>
          )}
        </div>
      )}
    </Section>
  );
}

/** Dashboard → AI gym pushes: Gemini-only, from all your data, in the morning and evening windows. */
export function AiPush({
  appKey,
  ready,
  push,
  onToast,
  onChanged,
}: {
  appKey: string;
  ready: boolean;
  push?: { on: boolean; perWindow: number; am: [string, string]; pm: [string, string]; midday: boolean; personal: string };
  onToast: (m: string) => void;
  onChanged: () => void;
}) {
  const [personal, setPersonal] = useState(push?.personal ?? "");
  const [busy, setBusy] = useState(false);
  const p = push ?? { on: true, perWindow: 3, am: ["04:00", "08:00"] as [string, string], pm: ["18:00", "20:00"] as [string, string], midday: true, personal: "" };
  const save = async (value: Record<string, unknown>, msg?: string) => {
    setBusy(true);
    const r = await fetch("/api/save", { method: "POST", headers: { "content-type": "application/json", "x-app-key": appKey }, body: JSON.stringify({ type: "settings", value }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return onToast("Couldn't save. Try again.");
    if (msg) onToast(msg);
    onChanged();
  };
  const time = (k: string, v: string) => (
    <input type="time" value={v} disabled={busy} onChange={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && save({ [k]: e.target.value })} />
  );
  return (
    <Section
      title="AI gym pushes"
      footer="Written only by Gemini when they're sent, from all your data: gym history, the days you skip, weight pace vs goal, protein, sleep. Savage on purpose. They stop for the day once your gym visit is logged. If Gemini can't answer, it tries again 15 minutes later instead of sending a canned message."
    >
      <label className="row">
        <div className="grow">
          <div>Brutal personal gym pushes</div>
          <div className="secondary small">{p.on ? `${p.perWindow} each morning and evening window` : "Off"}</div>
        </div>
        <input type="checkbox" role="switch" className="switch" aria-label="AI gym pushes" checked={p.on} disabled={!ready || busy} onChange={(e) => save({ aiPushOn: e.target.checked })} />
      </label>
      <div className="row ai-window">
        <span className="grow">Morning</span>
        {time("aiAmFrom", p.am[0])}
        <span className="secondary">to</span>
        {time("aiAmTo", p.am[1])}
      </div>
      <div className="row ai-window">
        <span className="grow">Evening</span>
        {time("aiPmFrom", p.pm[0])}
        <span className="secondary">to</span>
        {time("aiPmTo", p.pm[1])}
      </div>
      <div className="row nudge-gap" role="radiogroup" aria-label="Pushes per window">
        <span className="grow">Per window</span>
        {[2, 3, 4].map((n) => (
          <button key={n} role="radio" aria-checked={p.perWindow === n} className={`chip ${p.perWindow === n ? "on" : ""}`} disabled={busy} onClick={() => save({ aiPushPerWindow: n })}>
            {n}
          </button>
        ))}
      </div>
      <label className="row">
        <div className="grow">
          <div>Midday check-ins (12:30, 3:30)</div>
          <div className="secondary small">Gemini picks your weakest number and hits it</div>
        </div>
        <input type="checkbox" role="switch" className="switch" aria-label="Midday AI check-ins" checked={p.midday} disabled={!ready || busy} onChange={(e) => save({ aiMidday: e.target.checked })} />
      </label>
      <div className="ai-personal">
        <b>What drives you (optional)</b>
        <span className="secondary small">Your why, what hurts, who you want to prove wrong, past attempts. Gemini uses it to make pushes land harder.</span>
        <textarea
          rows={3}
          maxLength={600}
          value={personal}
          placeholder="e.g. Tired of being the biggest guy in every photo. Want to run with my kids. Quit 3 times before at week 2."
          onChange={(e) => setPersonal(e.target.value)}
          onBlur={() => personal !== (p.personal ?? "") && save({ aiPersonal: personal.trim() }, "Saved. The next pushes will use it.")}
        />
      </div>
    </Section>
  );
}
