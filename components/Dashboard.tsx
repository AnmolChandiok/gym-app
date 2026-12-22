"use client";

import { useCallback, useEffect, useState } from "react";
import { timeLabel } from "@/lib/plan";
import { applyTheme, getTheme } from "@/lib/theme";
import Icon from "./Icon";
import { Section, ThemeToggle } from "./ui";
import ImportPlan from "./ImportPlan";
import AiNotify, { AiPush } from "./AiNotify";
import BackupAi from "./BackupAi";
import FoodOrders from "./FoodOrders";
import LiveActivities from "./LiveActivities";

interface Planned {
  slot: string;
  label: string;
  at: number;
  title: string;
  body: string;
  status: "sent" | "failed" | "missed" | "due" | "upcoming";
  sentAt: string | null;
}
interface Hist {
  at: string;
  label: string;
  title: string;
  body: string;
  sent: number;
  failed: number;
}
interface PlanU {
  id: string;
  date: string;
  at?: string;
  kind: string;
  title: string;
  body: string;
  applied?: Record<string, { from: unknown; to: unknown }>;
}
interface Data {
  nextRun: string;
  plan: PlanU[];
  settings: Record<string, string | number>;
  date: string;
  time: string;
  configured: boolean;
  reminders: boolean;
  essentialsOnly: boolean;
  ai?: {
    on: boolean;
    spice: number;
    ready: boolean;
    push?: { on: boolean; perWindow: number; am: [string, string]; pm: [string, string]; midday: boolean; personal: string };
  };
  phones: { id: string; label: string; service: string; added: string }[];
  today: Planned[];
  skipped: string[];
  week: { date: string; count: number }[];
  history: Hist[];
  library: { slot: string; label: string; messages: number }[];
}

const TARGET_LABELS: Record<string, [string, string]> = {
  proteinTarget: ["Protein", "g/day"],
  kcalTarget: ["Calories", "kcal/day"],
  waterTarget: ["Water", "L/day"],
  stepsTarget: ["Steps", "/day"],
  gymPerWeek: ["Gym days", "/week"],
  gymTime: ["Gym time", ""],
  goalWeight: ["Goal weight", "kg"],
  goalDate: ["Goal date", ""],
  startWeight: ["Start weight", "kg"],
};
const fmtTarget = (k: string, v: unknown) => `${typeof v === "number" ? v.toLocaleString("en-IN") : String(v)}${TARGET_LABELS[k]?.[1] ? ` ${TARGET_LABELS[k][1]}` : ""}`;

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const KEY = "gym-app-key";
const STATUS: Record<Planned["status"], string> = { sent: "Sent", failed: "Not delivered", missed: "Not sent", due: "Sending…", upcoming: "Coming" };

/** A dashboard for the push notification system: status, today's timeline, send now, history, library. */
export default function Dashboard() {
  const [key, setKey] = useState<string | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const removePhone = async (id: string) => {
    if (key === null) return;
    setConfirmId(null);
    const r = await fetch("/api/push/dashboard", { method: "DELETE", headers: { "content-type": "application/json", "x-app-key": key }, body: JSON.stringify({ id }) }).catch(() => null);
    setToast(r?.ok ? "Phone removed. It won't get notifications until reminders are turned on again there." : "Couldn't remove it. Try again.");
    load(key);
  };

  const load = useCallback(async (k: string) => {
    try {
      const r = await fetch("/api/push/dashboard", { headers: { "x-app-key": k }, cache: "no-store" });
      if (r.status === 401) {
        setErr("Wrong password");
        setKey("");
        return;
      }
      setData(await r.json());
      setErr(null);
    } catch {
      setErr("Can't reach the app. Check your connection.");
    }
  }, []);

  useEffect(() => {
    applyTheme(getTheme());
    let k = "";
    try {
      k = localStorage.getItem(KEY) ?? "";
    } catch {}
    setKey(k);
    load(k);
    const id = setInterval(() => load(k), 30_000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const send = async (kind: "test" | "custom") => {
    if (key === null) return;
    setBusy(kind);
    try {
      const r = await fetch(kind === "test" ? "/api/push/test" : "/api/push/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-app-key": key },
        body: kind === "custom" ? JSON.stringify({ title, body }) : undefined,
      }).then((x) => x.json());
      if (r.error) setToast(r.error);
      else {
        setToast(r.sent ? `Sent to ${r.sent} phone${r.sent > 1 ? "s" : ""} ✓` : "No phone received it — turn on reminders in the app first.");
        if (kind === "custom" && r.sent) {
          setTitle("");
          setBody("");
        }
      }
      load(key);
    } catch {
      setToast("Couldn't send. Check your connection.");
    } finally {
      setBusy(null);
    }
  };

  if (key === "" && !data) {
    return (
      <div className="gate">
        <span className="gate-icon">
          <Icon name="bell" size={32} stroke={2.4} />
        </span>
        <h1>Notifications</h1>
        <p>Enter your app password.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const k = pw.trim();
            try {
              localStorage.setItem(KEY, k);
            } catch {}
            setKey(k);
            load(k);
          }}
        >
          <input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn-filled" type="submit">
            Open dashboard
          </button>
        </form>
        {err && <p className="err">{err}</p>}
      </div>
    );
  }

  if (!data) return <div className="state-screen">{err ?? "Loading…"}</div>;

  const now = Number(data.time.slice(0, 2)) * 60 + Number(data.time.slice(3));
  const next = data.today.find((n) => n.status === "upcoming" || n.status === "due");
  const sentToday = data.today.filter((n) => n.status === "sent").length + data.history.filter((h) => h.at.slice(0, 10) && ["Test", "Custom", "+1 gym day"].includes(h.label) && new Date(h.at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === data.date).length;
  const maxWeek = Math.max(1, ...data.week.map((w) => w.count));

  return (
    <div className="app no-tabbar">
      <main className="screen dash">
        <header className="nav-large">
          <div className="grow">
            <p className="eyebrow">Push notifications</p>
            <h1>Dashboard</h1>
            <p className="nav-sub">
              {new Date(`${data.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} · {timeLabel(data.time)} IST
            </p>
          </div>
          <ThemeToggle />
          <a className="arrow-btn light" href="/" aria-label="Back to the app">
            <Icon name="home" size={18} stroke={2.2} />
          </a>
        </header>

        {!data.configured && <div className="alert">Push keys aren&apos;t set on the server, so nothing can be sent.</div>}

        <div className="dash-stats">
          <div className="dash-stat lime">
            <span>Phones</span>
            <b>{data.phones.length}</b>
            <small>{data.phones.length ? data.phones.map((p) => p.label.split(" ")[0]).join(", ") : "None yet"}</small>
          </div>
          <div className="dash-stat forest">
            <span>Sent today</span>
            <b>{sentToday}</b>
            <small>of {data.today.length} planned</small>
          </div>
          <div className="dash-stat ink">
            <span>Next</span>
            <b>
              {next ? timeLabel(hhmm(next.at)).replace(/ (AM|PM)$/, "") : "—"}
              {next && <em>{timeLabel(hhmm(next.at)).slice(-2)}</em>}
            </b>
            <small>{next ? next.label : "Done for today"}</small>
            {next && <small>in {Math.max(0, next.at - now) >= 60 ? `${Math.floor((next.at - now) / 60)} h ${(next.at - now) % 60} min` : `${Math.max(0, next.at - now)} min`}</small>}
          </div>
        </div>

        <div className="cols">
          <div className="col">
            <ImportPlan appKey={key ?? ""} settings={data.settings} onToast={setToast} onChanged={() => load(key ?? "")} />

            <FoodOrders appKey={key ?? ""} onToast={setToast} />
            <BackupAi appKey={key ?? ""} onToast={setToast} />

            <LiveActivities appKey={key ?? ""} onToast={setToast} />

            <AiPush appKey={key ?? ""} ready={!!data.ai?.ready} push={data.ai?.push} onToast={setToast} onChanged={() => load(key ?? "")} />

            <AiNotify appKey={key ?? ""} on={!!data.ai?.on} spice={data.ai?.spice ?? 2} ready={!!data.ai?.ready} onToast={setToast} onChanged={() => load(key ?? "")} />

            <Section title="Send now" footer="Goes to every phone with reminders on. Max 60 characters for the title, 200 for the message.">
              <label className="row field">
                <span className="grow">Title</span>
                <input value={title} maxLength={60} placeholder="e.g. Leg day, no excuses 💪" onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="row field">
                <span className="grow">Message</span>
                <input value={body} maxLength={200} placeholder="What should it say?" onChange={(e) => setBody(e.target.value)} />
              </label>
              <div className="row dash-actions">
                <button className="btn-filled" onClick={() => send("custom")} disabled={!title.trim() || !body.trim() || busy !== null}>
                  {busy === "custom" ? "Sending…" : !title.trim() ? "Add a title" : !body.trim() ? "Add a message" : "Send"}
                </button>
                <button className="btn-tinted" onClick={() => send("test")} disabled={busy !== null}>
                  {busy === "test" ? "Sending…" : "Send test"}
                </button>
                <button
                  className="btn-tinted"
                  disabled={busy !== null}
                  onClick={async () => {
                    if (key === null) return;
                    setBusy("live");
                    setToast("Live tracker shuru: 4 updates, ~12 sec ke gap pe. Lock screen dekh.");
                    const r = await fetch("/api/push/live-test", { method: "POST", headers: { "x-app-key": key } }).then((x) => x.json()).catch(() => ({ error: "No connection" }));
                    setBusy(null);
                    setToast(r.error ? r.error : `Live tracker done: ${r.steps?.filter((x: { sent: number }) => x.sent).length ?? 0}/4 updates delivered`);
                    load(key);
                  }}
                >
                  {busy === "live" ? "Live chal raha…" : "🛵 Live test"}
                </button>
              </div>
            </Section>

            <Section
              title={`Phones · ${data.phones.length}`}
              footer="Each phone gets every notification. If you see the same one twice, remove the older entry for that phone. Turning reminders on again replaces a phone's old entry."
            >
              {data.phones.length === 0 && <div className="row secondary">No phones yet. Turn on reminders in the app (Progress → Phone access).</div>}
              {data.phones.map((ph) => (
                <div key={ph.id} className="row">
                  <span className="phone-ico">
                    <Icon name="bell" size={16} stroke={2.2} />
                  </span>
                  <div className="grow">
                    <div>{ph.label}</div>
                    <div className="secondary small">
                      Added {new Date(ph.added).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </div>
                  </div>
                  {confirmId === ph.id ? (
                    <button className="btn-tinted danger" onClick={() => removePhone(ph.id)}>
                      Confirm
                    </button>
                  ) : (
                    <button className="text-btn red small-btn" onClick={() => setConfirmId(ph.id)}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </Section>

            <Section title={`Today · ${data.today.length} planned`} footer={data.skipped.length ? `Skipped because the job's done: ${data.skipped.join(", ")}.` : "Each one skips itself when its job is already done."}>
              {data.today.map((n) => (
                <div key={n.slot} className={`row dash-row ${n.status}`}>
                  <span className="notif-time">{timeLabel(hhmm(n.at))}</span>
                  <div className="grow">
                    <span className="plan-time">{n.label}</span>
                    <div className="plan-title">{n.title}</div>
                    <div className="secondary small">{n.body}</div>
                  </div>
                  <span className={`dash-chip ${n.status}`}>{STATUS[n.status]}</span>
                </div>
              ))}
            </Section>
          </div>

          <div className="col">
            <Section title="How Claude updates your plan" footer={`Notifications pick up new numbers on the next run (every 15 minutes; next ≈ ${timeLabel(data.nextRun)}).`}>
              <ol className="flow">
                <li>
                  <b>We agree a change in chat</b>
                  <span>e.g. “raise protein to 170 g” or “move gym to 7 PM”.</span>
                </li>
                <li>
                  <b>Claude posts it to your app</b>
                  <span>A plan update with a note, plus any new targets. Your password protects it.</span>
                </li>
                <li>
                  <b>Targets change instantly</b>
                  <span>Today, the tiles, Goal, Upcoming and your widgets use the new numbers at once.</span>
                </li>
                <li>
                  <b>Notifications follow</b>
                  <span>The next reminders are written with the new targets and times.</span>
                </li>
              </ol>
            </Section>

            <Section title="Current targets">
              <div className="targets">
                {Object.entries(data.settings).map(([k, v]) => (
                  <div key={k}>
                    <span>{TARGET_LABELS[k]?.[0] ?? k}</span>
                    <b>{k === "gymTime" ? timeLabel(String(v)) : k === "goalDate" ? new Date(`${v}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) : fmtTarget(k, v)}</b>
                  </div>
                ))}
              </div>
            </Section>

            <Section title={`Plan updates · ${data.plan.length}`} footer="Newest first. Chips show exactly what each update changed.">
              {data.plan.length === 0 && <div className="row secondary">No updates yet.</div>}
              {data.plan.slice(0, 8).map((u) => (
                <div key={u.id} className="row dash-row">
                  <span className="notif-time">{new Date(`${u.date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}</span>
                  <div className="grow">
                    <span className="plan-time">{u.kind === "goal" ? "Goal" : u.kind === "rule" ? "Rule" : "Update"}</span>
                    <div className="plan-title">{u.title}</div>
                    <div className="secondary small plan-body clamp">{u.body}</div>
                    {u.applied && (
                      <div className="applied">
                        {Object.entries(u.applied).map(([k, c]) => (
                          <span key={k} className="dash-chip sent">
                            {TARGET_LABELS[k]?.[0] ?? k}: {fmtTarget(k, c.from)} → {fmtTarget(k, c.to)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </Section>

            <Section title="Next 7 days">
              <div className="dash-week">
                {data.week.map((w) => (
                  <div key={w.date} className="dash-week-col">
                    <div className="dash-week-bar">
                      <div style={{ height: `${(w.count / maxWeek) * 100}%` }} />
                    </div>
                    <b>{w.count}</b>
                    <span>{new Date(`${w.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}</span>
                  </div>
                ))}
              </div>
            </Section>

            <Section title="History" footer="The last 100 notifications sent, newest first.">
              {data.history.length === 0 && <div className="row secondary">Notifications you receive will show up here.</div>}
              {data.history.slice(0, 30).map((h, i) => (
                <div key={i} className="row dash-row">
                  <span className="notif-time">
                    {new Date(h.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}
                    <br />
                    {new Date(h.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}
                  </span>
                  <div className="grow">
                    <span className="plan-time">{h.label}</span>
                    <div className="plan-title">{h.title}</div>
                    <div className="secondary small">{h.body}</div>
                  </div>
                  <span className={`dash-chip ${h.sent ? "sent" : "failed"}`}>{h.sent ? `✓ ${h.sent}` : "✕"}</span>
                </div>
              ))}
            </Section>

            <Section title="Message library" footer="Each type cycles through its own shuffled list, so a message only repeats after the whole list has been used.">
              {data.library.map((l) => (
                <div key={l.slot} className="row">
                  <span className="grow">{l.label}</span>
                  <span className="secondary small">{["weigh"].includes(l.slot) ? `${l.messages} weeks` : ["plusone", "gap", "cheat"].includes(l.slot) ? "on events" : `${l.messages} days`}</span>
                  <b className="mono">{l.messages}</b>
                </div>
              ))}
              <div className="row">
                <b className="grow">Total</b>
                <b className="mono">{data.library.reduce((a, l) => a + l.messages, 0).toLocaleString("en-IN")}</b>
              </div>
            </Section>
          </div>
        </div>
      </main>
      {toast && (
        <div className="toast good" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
