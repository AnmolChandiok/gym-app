"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nextMilestone, streakDays, streakLabel, URGE_BREAKERS } from "@/lib/focus";
import { decodePlusCode } from "@/lib/pluscode";
import { currentPosition, distanceM, locationError } from "@/lib/device";
import { timeLabel } from "@/lib/plan";
import type { AppState, FocusData, HomeView } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { useSheetDrag } from "./ui";

/**
 * Focus: the no-fap / self-control streak. A card on Today, an SOS sheet for when an urge
 * hits, and settings (home location for the after-8-PM, at-home-only reminders).
 * The on-screen and lock-screen wording stays discreet.
 */
export default function FocusCard({ s, save, appKey, onNotice }: { s: AppState; save: Save; appKey: string; onNotice: (m: string) => void }) {
  const [f, setF] = useState<FocusData | undefined>(s.focus);
  const [home, setHome] = useState<HomeView | undefined>(s.home);
  const [sheet, setSheet] = useState<"sos" | "settings" | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => setF(s.focus), [s.focus]);
  useEffect(() => setHome(s.home), [s.home]);
  // Keep the day count right if the app stays open past midnight.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const days = useMemo(() => streakDays(f), [f, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = nextMilestone(days);
  const st = s.settings;
  const homeSet = !!(st.homeLat && st.homeLng);

  const act = async (body: object) => {
    const r = await fetch("/api/focus", { method: "POST", headers: { "content-type": "application/json", "x-app-key": appKey }, body: JSON.stringify(body) }).catch(() => null);
    const j = r?.ok ? await r.json() : null;
    if (j?.focus) setF(j.focus);
    else onNotice("Couldn't save. Check your connection.");
    return !!j?.focus;
  };
  const beat = async () => {
    if (await act({ action: "urge" })) onNotice("Urge beaten 💪 That's how the habit dies.");
  };

  if (!st.focusOn) return null;
  return (
    <>
      <section id="focus" className="focus-card" aria-label="Focus streak">
        <div className="focus-top">
          <div className="grow">
            <span className="focus-eyebrow">
              <Icon name="lock" size={13} stroke={2.6} /> MIND CONTROL
            </span>
            <div className="focus-days">
              <b>{days}</b>
              <span>{days === 1 ? "day" : "days"}</span>
            </div>
            <p className="focus-line">{streakLabel(days)}</p>
          </div>
          <button className="focus-gear" onClick={() => setSheet("settings")} aria-label="Focus settings">
            <span className="focus-more" aria-hidden="true">•••</span>
          </button>
        </div>
        <div className="focus-bar" aria-hidden="true">
          <div style={{ width: `${Math.round(m.progress * 100)}%` }} />
        </div>
        <div className="focus-meta">
          <span>
            {m.toNext} {m.toNext === 1 ? "day" : "days"} to {m.next}
          </span>
          <span>Best {Math.max(f?.best ?? 0, days)}</span>
          <span>
            {f?.urges ?? 0} {(f?.urges ?? 0) === 1 ? "urge" : "urges"} beaten
          </span>
        </div>
        <div className="focus-actions">
          <button className="focus-sos" onClick={() => setSheet("sos")}>
            <Icon name="bolt" size={17} stroke={2.6} /> Urge? SOS
          </button>
          <button className="focus-beat" onClick={beat}>
            <Icon name="check" size={16} stroke={2.8} /> Beat one
          </button>
        </div>
        <button className="focus-home" onClick={() => setSheet("settings")}>
          {!homeSet ? (
            <>⚠️ Set your home to get evening reminders</>
          ) : (
            <>
              <span className={`focus-dot ${home?.atHome ? "on" : ""}`} />
              {home?.atHome ? "At home" : "Not home"} · reminders after {timeLabel(st.focusFrom)}
              {st.focusNotify ? "" : " (off)"}
            </>
          )}
        </button>
      </section>
      {sheet === "sos" && <SosSheet reasons={f?.reasons} days={days} onClose={() => setSheet(null)} onBeat={async () => (await beat(), setSheet(null))} />}
      {sheet === "settings" && (
        <FocusSettings
          s={s}
          save={save}
          f={f}
          days={days}
          act={act}
          onNotice={onNotice}
          onClose={() => setSheet(null)}
          onHome={(h) => setHome(h)}
          appKey={appKey}
        />
      )}
    </>
  );
}

function SosSheet({ reasons, days, onClose, onBeat }: { reasons?: string; days: number; onClose: () => void; onBeat: () => void }) {
  const drag = useSheetDrag(onClose);
  const [left, setLeft] = useState(90);
  const [idea, setIdea] = useState(() => Math.floor(Math.random() * URGE_BREAKERS.length));
  useEffect(() => {
    const id = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  // 4 in · 4 hold · 6 out
  const phase = (90 - left) % 14;
  const breath = phase < 4 ? "Breathe in" : phase < 8 ? "Hold" : "Breathe out";
  const R = 70;
  const C = 2 * Math.PI * R;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet sos-sheet" ref={drag.ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" {...drag.handle} />
        <div className="sheet-nav" {...drag.handle}>
          <button className="text-btn" onClick={onClose}>
            Close
          </button>
          <b>90 seconds</b>
          <span style={{ width: 50 }} />
        </div>
        <div className="sos-ring">
          <svg width="180" height="180" viewBox="0 0 180 180" aria-hidden="true">
            <circle cx="90" cy="90" r={R} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="10" />
            <circle
              cx="90"
              cy="90"
              r={R}
              fill="none"
              stroke="var(--lime)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${(C * left) / 90} ${C}`}
              transform="rotate(-90 90 90)"
              style={{ transition: "stroke-dasharray 1s linear" }}
            />
          </svg>
          <div className={`sos-center ${phase < 4 ? "in" : phase < 8 ? "hold" : "out"}`}>
            <b>{left > 0 ? left : "✓"}</b>
            <span>{left > 0 ? breath : "It passed."}</span>
          </div>
        </div>
        <p className="sos-truth">The urge peaks and fades in a few minutes. You don&rsquo;t have to fight it, just don&rsquo;t feed it. Day {days} is on the line.</p>
        <div className="sos-idea">
          <span>Do this now</span>
          <b>{URGE_BREAKERS[idea]}</b>
          <button className="text-btn small-btn" onClick={() => setIdea((idea + 1) % URGE_BREAKERS.length)}>
            Another idea
          </button>
        </div>
        {reasons && (
          <div className="sos-reasons">
            <span>Why you started</span>
            <p>{reasons}</p>
          </div>
        )}
        <button className="btn-filled big" onClick={onBeat}>
          I beat it 💪
        </button>
      </div>
    </div>
  );
}

function FocusSettings({
  s,
  save,
  f,
  days,
  act,
  onNotice,
  onClose,
  onHome,
  appKey,
}: {
  s: AppState;
  save: Save;
  f?: FocusData;
  days: number;
  act: (b: object) => Promise<boolean>;
  onNotice: (m: string) => void;
  onClose: () => void;
  onHome: (h: HomeView) => void;
  appKey: string;
}) {
  const drag = useSheetDrag(onClose);
  const st = s.settings;
  const [reasons, setReasons] = useState(f?.reasons ?? "");
  const [startDays, setStartDays] = useState(String(days));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [showNudge, setShowNudge] = useState(false);
  const [sample, setSample] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const saved = useRef(false);

  const setHomeAt = async (lat: number, lng: number, how: string) => {
    await save({ type: "settings", value: { homeLat: lat, homeLng: lng } });
    onNotice(`Home saved (${how}). Reminders come after ${timeLabel(st.focusFrom)} while you're there.`);
    // If you're there right now, tell the server.
    try {
      const pos = await currentPosition(8000);
      if (distanceM(pos.coords.latitude, pos.coords.longitude, lat, lng) <= st.homeRadius) {
        const r = await fetch("/api/presence", { method: "POST", headers: { "content-type": "application/json", "x-app-key": appKey }, body: JSON.stringify({ place: "home", event: "here", via: "app" }) });
        if (r.ok) onHome({ atHome: true, since: Date.now(), via: "app" });
      }
    } catch {}
  };
  const useHere = async () => {
    setBusy("gps");
    try {
      const pos = await currentPosition(15000);
      await setHomeAt(Math.round(pos.coords.latitude * 1e6) / 1e6, Math.round(pos.coords.longitude * 1e6) / 1e6, `±${Math.round(pos.coords.accuracy)} m`);
    } catch (e) {
      onNotice(locationError(e));
    } finally {
      setBusy(null);
    }
  };
  const useCode = async () => {
    const p = decodePlusCode(code);
    if (!p) return onNotice("That doesn't look like a Plus Code. It looks like J4W8+CR (Google Maps → tap the blue dot).");
    await setHomeAt(p.lat, p.lng, "Plus Code");
    setCode("");
  };
  const close = async () => {
    if (!saved.current && reasons !== (f?.reasons ?? "")) await act({ action: "reasons", text: reasons });
    onClose();
  };
  const url = (ev: string) => `${origin}/api/presence?place=home&event=${ev}`;
  const copy = (v: string) =>
    navigator.clipboard
      .writeText(v)
      .then(() => onNotice("Copied"))
      .catch(() => onNotice("Long-press to copy"));

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet" ref={drag.ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" {...drag.handle} />
        <div className="sheet-nav" {...drag.handle}>
          <span style={{ width: 50 }} />
          <b>Focus</b>
          <button className="text-btn strong" onClick={close}>
            Done
          </button>
        </div>

        <div className="section-head">Home (for evening reminders)</div>
        <div className="group">
          <div className="row">
            <div className="grow">
              <div>{st.homeLat ? "Home is set" : "Home not set yet"}</div>
              <div className="secondary small">
                {st.homeLat ? `${st.homeLat.toFixed(5)}, ${st.homeLng.toFixed(5)} · within ${st.homeRadius} m` : "Do this once, while you're at home."}
              </div>
            </div>
          </div>
          <button className="row" onClick={useHere} disabled={busy !== null}>
            <Icon name="location" size={18} stroke={2.2} />
            <span className="grow">{busy === "gps" ? "Getting your location…" : "Set home to where I am now"}</span>
          </button>
          <div className="row field">
            <input value={code} placeholder="or paste a Plus Code" onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && useCode()} />
            <button className="text-btn strong" onClick={useCode} disabled={!code.trim()}>
              Use
            </button>
          </div>
        </div>
        <p className="section-foot">The most accurate: tap &ldquo;Set home to where I am now&rdquo; once while you&rsquo;re in your room.</p>

        <div className="section-head">Reminders</div>
        <div className="group">
          <label className="row">
            <span className="grow">Evening reminders at home</span>
            <input type="checkbox" role="switch" className="switch" checked={st.focusNotify} onChange={(e) => save({ type: "settings", value: { focusNotify: e.target.checked } })} />
          </label>
          <label className="row field">
            <span className="grow">Only after</span>
            <input type="time" value={st.focusFrom} onChange={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && save({ type: "settings", value: { focusFrom: e.target.value } })} />
          </label>
          <button className="row" onClick={() => setShowSetup(!showSetup)} aria-expanded={showSetup}>
            <span className="grow">Know when I&rsquo;m home, even with the app closed</span>
            <Icon name="chevron" size={16} className={`chev ${showSetup ? "rot" : ""}`} />
          </button>
          {showSetup && (
            <div className="setup-steps">
              <ol>
                <li>
                  Shortcuts → <b>Automation</b> → <b>+</b> → <b>Arrive</b> → Location: your home → <b>Run Immediately</b> → Next.
                </li>
                <li>
                  Add <b>Get Contents of URL</b>, paste this, Method <b>POST</b>, Header <b>x-app-key</b> = your app password:
                  <button className="copy-row" onClick={() => copy(url("arrive"))}>
                    <code>{url("arrive")}</code>
                    <span className="text-btn small-btn">Copy</span>
                  </button>
                </li>
                <li>
                  Make a second one for <b>Leave</b> with:
                  <button className="copy-row" onClick={() => copy(url("leave"))}>
                    <code>{url("leave")}</code>
                    <span className="text-btn small-btn">Copy</span>
                  </button>
                </li>
              </ol>
              <p className="secondary small">Without this, the app notices you&rsquo;re home when you open it.</p>
            </div>
          )}
        </div>
        <p className="section-foot">
          Notifications stay discreet on your lock screen: they talk about &ldquo;the urge&rdquo; and &ldquo;the streak&rdquo;, never anything explicit. Gemini writes them fresh if that&rsquo;s on.
        </p>

        <div className="section-head">Pop-ups while I&rsquo;m home</div>
        <div className="group">
          <label className="row">
            <div className="grow">
              <div>Remind me when I open apps</div>
              <div className="secondary small">Instagram, YouTube, Safari… you choose the apps</div>
            </div>
            <input type="checkbox" role="switch" className="switch" checked={st.focusNudges} onChange={(e) => save({ type: "settings", value: { focusNudges: e.target.checked } })} />
          </label>
          <div className="row nudge-gap" role="radiogroup" aria-label="How often">
            <span className="grow">At most every</span>
            {[1, 5, 15].map((g) => (
              <button key={g} role="radio" aria-checked={st.focusNudgeGap === g} className={`chip ${st.focusNudgeGap === g ? "on" : ""}`} onClick={() => save({ type: "settings", value: { focusNudgeGap: g } })}>
                {g} min
              </button>
            ))}
          </div>
          <label className="row">
            <span className="grow">Only after {timeLabel(st.focusFrom)}</span>
            <input type="checkbox" role="switch" className="switch" checked={st.focusNudgeAfterOnly} onChange={(e) => save({ type: "settings", value: { focusNudgeAfterOnly: e.target.checked } })} />
          </label>
          <button
            className="row"
            onClick={async () => {
              const r = await fetch("/api/focus/nudge?test=1", { headers: { "x-app-key": appKey }, cache: "no-store" }).catch(() => null);
              setSample(r?.ok ? await r.text() : "Couldn't load a sample.");
            }}
          >
            <span className="grow">Show me a sample pop-up</span>
            <Icon name="chevron" size={16} />
          </button>
          {sample && (
            <div className="nudge-sample">
              <span className="ai-notif-app">SHORTCUTS · now</span>
              <p>{sample}</p>
            </div>
          )}
          <button className="row" onClick={() => setShowNudge(!showNudge)} aria-expanded={showNudge}>
            <span className="grow">Set it up on iPhone (2 minutes)</span>
            <Icon name="chevron" size={16} className={`chev ${showNudge ? "rot" : ""}`} />
          </button>
          {showNudge && (
            <div className="setup-steps">
              <ol>
                <li>
                  Shortcuts → <b>Automation</b> → <b>+</b> → <b>App</b> → <b>Choose</b> the apps where it starts (Instagram, YouTube, Safari, Chrome, X, Reddit, Snapchat, Telegram…) → <b>Is Opened</b> →{" "}
                  <b>Run Immediately</b> → Next → <b>New Blank Automation</b>.
                </li>
                <li>
                  Add <b>Get Contents of URL</b> and paste this. Tap the arrow, add Header <b>x-app-key</b> = your app password:
                  <button className="copy-row" onClick={() => copy(`${origin}/api/focus/nudge`)}>
                    <code>{origin}/api/focus/nudge</code>
                    <span className="text-btn small-btn">Copy</span>
                  </button>
                </li>
                <li>
                  Add <b>If</b> → <b>Contents of URL</b> → <b>has any value</b>.
                </li>
                <li>
                  Inside the If, add <b>Show Notification</b> with <b>Contents of URL</b> as the text. Done.
                </li>
              </ol>
              <p className="secondary small">
                It only pops up while the app knows you&rsquo;re home, so also set up the Arrive/Leave home automations above. Want a pop-up you must tap to close? Use <b>Show Alert</b> instead of Show
                Notification. To test: add <code>?test=1</code> to the link, run the automation once, then remove it.
              </p>
            </div>
          )}
        </div>
        <p className="section-foot">An iPhone doesn&rsquo;t let any app watch what you do on the phone; Shortcuts can run something when an app opens, so that&rsquo;s the trigger. The messages stay discreet.</p>

        <div className="section-head">Why you&rsquo;re doing this</div>
        <div className="group">
          <textarea
            className="focus-reasons"
            rows={3}
            value={reasons}
            maxLength={500}
            placeholder="e.g. Energy for the gym. Clear head at work. Respect for myself."
            onChange={(e) => setReasons(e.target.value)}
            onBlur={async () => {
              if (reasons !== (f?.reasons ?? "")) {
                saved.current = true;
                await act({ action: "reasons", text: reasons });
              }
            }}
          />
        </div>
        <p className="section-foot">Shown in SOS when an urge hits, and used by the coach in your reminders.</p>

        <div className="section-head">Streak</div>
        <div className="group">
          <label className="row field">
            <span className="grow">Already clean for</span>
            <input inputMode="numeric" value={startDays} onChange={(e) => setStartDays(e.target.value.replace(/\D/g, ""))} style={{ width: 70 }} />
            <button className="text-btn strong" onClick={async () => (await act({ action: "start", days: Number(startDays || 0) })) && onNotice(`Streak set to ${startDays || 0} days`)}>
              Set
            </button>
          </label>
          {confirmReset ? (
            <div className="row focus-reset">
              <span className="grow small">No shame. Your best ({Math.max(f?.best ?? 0, days)} days) stays. Reset to day 0?</span>
              <button
                className="btn-tinted danger"
                onClick={async () => {
                  if (await act({ action: "slip" })) {
                    onNotice("Reset. Day 0 starts now. One slip doesn't erase what you built.");
                    setConfirmReset(false);
                    setStartDays("0");
                  }
                }}
              >
                Reset
              </button>
            </div>
          ) : (
            <button className="row" onClick={() => setConfirmReset(true)}>
              <span className="grow red">I slipped. Start again</span>
            </button>
          )}
        </div>
        <p className="section-foot">{f?.slips?.length ? `Resets so far: ${f.slips.length}. Every restart is shorter to recover from.` : "Every evening you hold, the urge gets weaker."}</p>
      </div>
    </div>
  );
}
