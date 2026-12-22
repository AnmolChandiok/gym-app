"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nextMilestone, streakDays, URGE_BREAKERS } from "@/lib/focus";
import { decodePlusCode } from "@/lib/pluscode";
import { currentPosition, distanceM, enablePush, locationError, notificationPermission } from "@/lib/device";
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
    if (await act({ action: "urge" })) onNotice("Shabash 💪 Urge haraya. Aise hi aadat marti hai.");
  };
  const [confirmReset, setConfirmReset] = useState(false);
  const reset = async () => {
    if (await act({ action: "slip" })) {
      onNotice("Koi baat nahi. Aaj se phir Day 0. Best record safe hai.");
      setConfirmReset(false);
    }
  };
  // First time: a 3-line "kaise kaam karta hai" right on the card (can be closed).
  const [howOpen, setHowOpen] = useState(() => {
    try {
      return localStorage.getItem("gym-focus-how-seen") !== "1";
    } catch {
      return true;
    }
  });
  const toggleHow = () => {
    setHowOpen(!howOpen);
    try {
      localStorage.setItem("gym-focus-how-seen", "1");
    } catch {}
  };
  const best = Math.max(f?.best ?? 0, days);

  if (!st.focusOn) return null;
  return (
    <>
      <section id="focus" className="focus-card" aria-label="No-fap streak">
        <div className="focus-top">
          <div className="grow">
            <span className="focus-eyebrow">
              <Icon name="lock" size={13} stroke={2.6} /> MIND CONTROL · NO-FAP STREAK
            </span>
            <div className="focus-days">
              <b>{days}</b>
              <span>din se control mein</span>
            </div>
            <p className="focus-line">
              {days === 0 ? "Aaj Day 0 hai. Aaj raat jeet, kal Day 1." : `${m.toNext} din aur → ${m.next} din ka milestone`}
              {best > 0 ? ` · Best: ${best} din` : ""}
            </p>
          </div>
          <button className="focus-gear" onClick={() => setSheet("settings")} aria-label="Mind control settings">
            <span className="focus-more" aria-hidden="true">•••</span>
          </button>
        </div>
        <div className="focus-bar" aria-hidden="true">
          <div style={{ width: `${Math.round(m.progress * 100)}%` }} />
        </div>

        <div className="focus-actions">
          <button className="focus-sos" onClick={() => setSheet("sos")}>
            🆘 Urge aa rahi hai
          </button>
          <button className="focus-beat" onClick={beat}>
            💪 Urge jeet liya
          </button>
        </div>
        <div className="focus-foot">
          <span>
            {f?.urges ?? 0} baar urge haraya
          </span>
          {confirmReset ? (
            <span className="focus-reset-ask">
              Reset to Day 0?
              <button className="focus-link red" onClick={reset}>
                Haan
              </button>
              <button className="focus-link" onClick={() => setConfirmReset(false)}>
                Nahi
              </button>
            </span>
          ) : (
            <button className="focus-link" onClick={() => setConfirmReset(true)}>
              Galti ho gayi? Reset
            </button>
          )}
        </div>

        <button className="focus-how-btn" onClick={toggleHow} aria-expanded={howOpen}>
          {howOpen ? "Samajh gaya ✓" : "Yeh kaise kaam karta hai?"}
        </button>
        {howOpen && (
          <ol className="focus-how">
            <li>
              <b>Streak:</b> jitne din bina masturbation ke, utna number. Apne aap har din +1 hota hai, kuch dabana nahi.
            </li>
            <li>
              <b>Urge aaye to</b> 🆘 dabao: 90 second saans + ek kaam jo abhi karna hai. Jeet gaye to 💪 dabao.
            </li>
            <li>
              <b>Galti ho gayi</b> to &ldquo;Reset&rdquo;: Day 0 se phir shuru, best record save rehta hai. Koi sharam nahi.
            </li>
            <li>
              <b>Ghar pe raat {timeLabel(st.focusFrom)} ke baad</b> reminders aayenge, aur Instagram/YouTube kholne par chhota pop-up.{" "}
              {!homeSet && "Iske liye ••• mein setup karo (2 minute)."}
            </li>
          </ol>
        )}

        <button className="focus-home" onClick={() => setSheet("settings")}>
          {!homeSet ? (
            <>⚠️ Ghar set nahi hai, isliye reminders band hain. Setup karo →</>
          ) : (
            <>
              <span className={`focus-dot ${home?.atHome ? "on" : ""}`} />
              {home?.atHome ? "Ghar pe ho" : "Ghar pe nahi"} · reminders raat {timeLabel(st.focusFrom)} ke baad
              {st.focusNotify ? "" : " (band)"}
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
  const breath = phase < 4 ? "Saans andar" : phase < 8 ? "Roko" : "Saans bahar";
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
          <b>90 second</b>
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
            <span>{left > 0 ? breath : "Nikal gaya."}</span>
          </div>
        </div>
        <p className="sos-truth">Urge kuch minute mein khud utar jaati hai. Ladna nahi hai, bas usko khaana mat do. Day {days} daav pe hai.</p>
        <div className="sos-idea">
          <span>Abhi yeh karo</span>
          <b>{URGE_BREAKERS[idea]}</b>
          <button className="text-btn small-btn" onClick={() => setIdea((idea + 1) % URGE_BREAKERS.length)}>
            Doosra idea
          </button>
        </div>
        {reasons && (
          <div className="sos-reasons">
            <span>Tune kyun shuru kiya tha</span>
            <p>{reasons}</p>
          </div>
        )}
        <button className="btn-filled big" onClick={onBeat}>
          Jeet gaya 💪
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
          <b>Mind control</b>
          <button className="text-btn strong" onClick={close}>
            Done
          </button>
        </div>

        <EasySetup s={s} save={save} appKey={appKey} onNotice={onNotice} useHere={useHere} busy={busy === "gps"} />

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

/**
 * Mind control setup as a checklist: each step shows ✓ once it's really working.
 * The Shortcut links already contain your app password, so each automation is: pick the
 * trigger, add "Get Contents of URL", paste.
 */
function EasySetup({
  s,
  save,
  appKey,
  onNotice,
  useHere,
  busy,
}: {
  s: AppState;
  save: Save;
  appKey: string;
  onNotice: (m: string) => void;
  useHere: () => void;
  busy: boolean;
}) {
  const st = s.settings;
  const [setup, setSetup] = useState<{ lastShortcutAt: number | null; lastNudgeCallAt: number | null; linkKey?: string } | null>(null);
  const [open, setOpen] = useState<"home" | "apps" | null>(null);
  const [pushing, setPushing] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  // The link key, not the password: these links get pasted into Shortcuts.
  const lk = setup?.linkKey ?? "";
  const k = lk ? `&key=${encodeURIComponent(lk)}` : "";
  const links = {
    arrive: `${origin}/api/presence?place=home&event=arrive${k}`,
    leave: `${origin}/api/presence?place=home&event=leave${k}`,
    apps: `${origin}/api/focus/nudge?${k.slice(1)}`,
  };
  const refresh = () =>
    fetch("/api/focus", { headers: { "x-app-key": appKey }, cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setSetup(j.setup ?? null))
      .catch(() => {});
  useEffect(() => {
    refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = (v: string, what: string) =>
    navigator.clipboard
      .writeText(v)
      .then(() => onNotice(`Copied the ${what} link`))
      .catch(() => onNotice("Long-press the link to copy it"));
  const notifOn = st.reminders && notificationPermission() === "granted";
  const ago = (t: number | null) => {
    if (!t) return null;
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  };
  const steps = [
    { done: !!(st.homeLat && st.homeLng), title: "Set your home", sub: st.homeLat ? "Saved" : "Tap while you're at home" },
    { done: notifOn, title: "Allow notifications", sub: notifOn ? "On" : "So reminders can reach you" },
    { done: !!setup?.lastShortcutAt, title: "Know when I'm home", sub: setup?.lastShortcutAt ? `Working · last ${ago(setup.lastShortcutAt)}` : "2 Shortcuts: arrive + leave home" },
    { done: !!setup?.lastNudgeCallAt, title: "Pop-ups when I open apps", sub: setup?.lastNudgeCallAt ? `Working · last ${ago(setup.lastNudgeCallAt)}` : "1 Shortcut: Instagram, YouTube…" },
  ];
  const doneCount = steps.filter((x) => x.done).length;

  return (
    <>
      <div className="section-head">
        Setup · {doneCount}/4 done
        <button className="text-btn small-btn" onClick={refresh}>
          Check again
        </button>
      </div>
      <div className="group easy-setup">
        {/* 1. home */}
        <div className="row">
          <span className={`step-dot ${steps[0].done ? "ok" : ""}`}>{steps[0].done ? "✓" : "1"}</span>
          <div className="grow">
            <div>{steps[0].title}</div>
            <div className="secondary small">{steps[0].sub}</div>
          </div>
          {!steps[0].done && (
            <button className="btn-tinted" onClick={useHere} disabled={busy}>
              {busy ? "Finding you…" : "I'm home"}
            </button>
          )}
        </div>
        {/* 2. notifications */}
        <div className="row">
          <span className={`step-dot ${steps[1].done ? "ok" : ""}`}>{steps[1].done ? "✓" : "2"}</span>
          <div className="grow">
            <div>{steps[1].title}</div>
            <div className="secondary small">{steps[1].sub}</div>
          </div>
          {!steps[1].done && (
            <button
              className="btn-tinted"
              disabled={pushing}
              onClick={async () => {
                setPushing(true);
                const r = await enablePush(appKey);
                if (r.ok) await save({ type: "settings", value: { reminders: true } });
                else onNotice(r.reason);
                setPushing(false);
              }}
            >
              {pushing ? "…" : "Turn on"}
            </button>
          )}
        </div>
        {/* 3. arrive / leave home */}
        <button className="row" onClick={() => setOpen(open === "home" ? null : "home")} aria-expanded={open === "home"}>
          <span className={`step-dot ${steps[2].done ? "ok" : ""}`}>{steps[2].done ? "✓" : "3"}</span>
          <div className="grow">
            <div>{steps[2].title}</div>
            <div className="secondary small">{steps[2].sub}</div>
          </div>
          <Icon name="chevron" size={16} className={`chev ${open === "home" ? "rot" : ""}`} />
        </button>
        {open === "home" && (
          <div className="setup-steps">
            <ol>
              <li>
                Open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Arrive</b> → Location: <b>Home</b> (or your address) → <b>Run Immediately</b> → Next → <b>New Blank Automation</b>.
              </li>
              <li>
                Add action <b>Get Contents of URL</b> and paste:
                <button className="btn-tinted wide-btn" onClick={() => copy(links.arrive, "arrive")}>
                  Copy &ldquo;arrive home&rdquo; link
                </button>
              </li>
              <li>
                Make one more the same way with <b>Leave</b> instead of Arrive, and paste:
                <button className="btn-tinted wide-btn" onClick={() => copy(links.leave, "leave")}>
                  Copy &ldquo;leave home&rdquo; link
                </button>
              </li>
            </ol>
            <p className="secondary small">Nothing else to set: no method, no header. The links include your app password, so don&rsquo;t share them.</p>
          </div>
        )}
        {/* 4. pop-ups */}
        <button className="row" onClick={() => setOpen(open === "apps" ? null : "apps")} aria-expanded={open === "apps"}>
          <span className={`step-dot ${steps[3].done ? "ok" : ""}`}>{steps[3].done ? "✓" : "4"}</span>
          <div className="grow">
            <div>{steps[3].title}</div>
            <div className="secondary small">{steps[3].sub}</div>
          </div>
          <Icon name="chevron" size={16} className={`chev ${open === "apps" ? "rot" : ""}`} />
        </button>
        {open === "apps" && (
          <div className="setup-steps">
            <ol>
              <li>
                <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>App</b> → <b>Choose</b> Instagram, YouTube, Safari, Chrome… → <b>Is Opened</b> → <b>Run Immediately</b> → Next →{" "}
                <b>New Blank Automation</b>.
              </li>
              <li>
                Add <b>Get Contents of URL</b> and paste:
                <button className="btn-tinted wide-btn" onClick={() => copy(links.apps, "pop-up")}>
                  Copy &ldquo;pop-up&rdquo; link
                </button>
              </li>
              <li>
                Add <b>If</b> → tap <i>Input</i> → <b>Contents of URL</b> → condition <b>has any value</b>.
              </li>
              <li>
                Inside the If, add <b>Show Notification</b> and put <b>Contents of URL</b> as its text. Done.
              </li>
            </ol>
            <p className="secondary small">It only pops up while you&rsquo;re home, at most every {st.focusNudgeGap} min. Open one of those apps once, then tap &ldquo;Check again&rdquo; above.</p>
          </div>
        )}
      </div>
      <p className="section-foot">
        {doneCount === 4 ? "All set. Reminders come after " + timeLabel(st.focusFrom) + " at home, pop-ups when you open those apps." : "Steps 1 and 2 take a tap each. 3 and 4 are one-time iPhone Shortcuts: copy, paste, done."}
      </p>
    </>
  );
}
