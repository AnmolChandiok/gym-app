"use client";

import { useEffect, useRef, useState } from "react";
import { compressImage } from "@/lib/image";
import type { AppState } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { ThemeToggle } from "./ui";

interface Msg {
  role: "user" | "coach";
  text: string;
  image?: string;
  model?: string;
  sources?: { id: string; title: string }[];
  log?: { name: string; protein: number; kcal: number; done?: boolean };
  error?: boolean;
}

const STORE = "gym-coach-chat";
const SUGGESTIONS = [
  "Aaj ka protein kaise poora karun?",
  "Cheat meal kab le sakta hoon?",
  "Leg day pe knee dard ho to kya karun?",
  "Fat loss ke liye cardio kitna?",
  "Creatine lena chahiye?",
];

/** Pull the hidden <<log {...}>> line out of a reply. */
function splitLog(text: string): { text: string; log?: Msg["log"] } {
  const m0 = /<<log\s*(\{[\s\S]*?\})\s*>>/.exec(text);
  text = text.replace(/ ?\[[\w-]{11}\]/g, "");
  const m = m0;
  if (!m) return { text };
  try {
    const j = JSON.parse(m[1]);
    const protein = Math.round(Number(j.protein));
    const kcal = Math.round(Number(j.kcal));
    if (typeof j.name === "string" && protein >= 0 && protein < 300 && kcal >= 0 && kcal < 5000)
      return { text: text.replace(m[0], "").trim(), log: { name: j.name.slice(0, 60), protein, kcal } };
  } catch {}
  return { text: text.replace(m[0], "").trim() };
}

/** **bold** and links, nothing else, so replies read like chat. */
function Rich({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|(https?:\/\/[^\s)]+)/g;
  let i = 0;
  for (let m; (m = re.exec(text)); ) {
    if (m.index > i) out.push(text.slice(i, m.index));
    if (m[1]) out.push(<b key={m.index}>{m[1]}</b>);
    else {
      const yt = /youtube\.com\/watch\?v=([\w-]+)/.exec(m[2]);
      out.push(
        <a key={m.index} href={m[2]} target="_blank" rel="noreferrer">
          {yt ? "Watch on YouTube" : m[2]}
        </a>,
      );
    }
    i = m.index + m[0].length;
  }
  out.push(text.slice(i));
  return <>{out}</>;
}

export default function Coach({ s, save, today, appKey }: { s: AppState; save: Save; today: string; appKey: string | null }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<boolean | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) setMsgs(JSON.parse(raw));
    } catch {}
    fetch("/api/coach", { headers: { "x-app-key": appKey ?? "" } })
      .then((r) => r.json())
      .then((j) => setReady(!!j.ready))
      .catch(() => setReady(null));
  }, [appKey]);

  useEffect(() => {
    try {
      // Photos are big; keep the text history only.
      localStorage.setItem(STORE, JSON.stringify(msgs.slice(-40).map(({ image: _img, ...m }) => m)));
    } catch {}
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  const send = async (q?: string) => {
    const body = (q ?? text).trim();
    if ((!body && !image) || busy) return;
    const mine: Msg = { role: "user", text: body, image: image ?? undefined };
    const next = [...msgs.filter((m) => !m.error), mine];
    setMsgs(next);
    setText("");
    setImage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "content-type": "application/json", "x-app-key": appKey ?? "" },
        body: JSON.stringify({ messages: next.slice(-12).map(({ role, text, image }) => ({ role, text, image })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Coach couldn't answer. Try again.");
      const { text: reply, log } = splitLog(j.reply as string);
      setMsgs([...next, { role: "coach", text: reply, model: j.model, sources: j.sources, log }]);
    } catch (e) {
      setMsgs([...next, { role: "coach", text: (e as Error).message, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const logFood = (i: number) => {
    const m = msgs[i];
    if (!m.log || m.log.done) return;
    const food = s.food[today] ?? [];
    const t = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
    save({ type: "food", date: today, value: [...food, { id: Math.random().toString(36).slice(2, 10), name: m.log.name, protein: m.log.protein, kcal: m.log.kcal, t }] });
    setMsgs(msgs.map((x, j) => (j === i ? { ...x, log: { ...x.log!, done: true } } : x)));
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { dataUrl } = await compressImage(f, 1024, 0.7);
      setImage(dataUrl);
    } catch {
      setImage(null);
    }
  };

  return (
    <div className="coach">
      <header className="nav-large">
        <div className="grow">
          <p className="eyebrow">Mukesh sir style · Gemini</p>
          <h1>Coach</h1>
          <p className="nav-sub">Knows your plan, your logs and 610 of his videos</p>
        </div>
        {msgs.length > 0 && (
          <button className="text-btn" onClick={() => setMsgs([])} aria-label="Start a new chat">
            New
          </button>
        )}
        <ThemeToggle />
      </header>

      {ready === false && (
        <div className="coach-setup">
          <b>One step to switch the coach on</b>
          <ol>
            <li>Open aistudio.google.com/apikey and tap Create API key (free).</li>
            <li>In Vercel → gym-app → Settings → Environment Variables, add it as <code>GEMINI_API_KEY</code>.</li>
            <li>Redeploy. That&rsquo;s it.</li>
          </ol>
        </div>
      )}

      {msgs.length === 0 ? (
        <div className="coach-empty">
          <span className="coach-avatar big">
            <Icon name="sparkle" size={28} stroke={2.2} />
          </span>
          <p>
            Dosto, poocho kuch bhi: diet, workout, pain, supplements. Khane ki photo bhejo, protein main bataunga.
          </p>
          <div className="coach-suggest">
            {SUGGESTIONS.map((q) => (
              <button key={q} className="chip" onClick={() => send(q)} disabled={busy}>
                {q}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="coach-thread">
          {msgs.map((m, i) => (
            <div key={i} className={`bubble-row ${m.role}`}>
              {m.role === "coach" && (
                <span className="coach-avatar">
                  <Icon name="sparkle" size={15} stroke={2.4} />
                </span>
              )}
              <div className={`bubble ${m.role} ${m.error ? "error" : ""}`}>
                {m.image && <img src={m.image} alt="Your photo" />}
                {m.text && (
                  <div className="bubble-text">
                    <Rich text={m.text} />
                  </div>
                )}
                {m.log && (
                  <button className={`coach-log ${m.log.done ? "done" : ""}`} onClick={() => logFood(i)} disabled={m.log.done}>
                    <Icon name={m.log.done ? "check" : "plus"} size={16} stroke={2.6} />
                    {m.log.done ? "Logged" : "Log it"} · {m.log.name} · {m.log.protein} g · {m.log.kcal} kcal
                  </button>
                )}
                {m.sources && m.sources.length > 0 && (
                  <div className="coach-src">
                    {m.sources.map((v) => (
                      <a key={v.id} href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                        📺 {v.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <div className="bubble-row coach">
              <span className="coach-avatar">
                <Icon name="sparkle" size={15} stroke={2.4} />
              </span>
              <div className="bubble coach typing" aria-label="Coach is typing">
                <i />
                <i />
                <i />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      <form
        className="coach-input"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {image && (
          <div className="coach-attach">
            <img src={image} alt="Photo to send" />
            <button type="button" className="icon-btn tint" aria-label="Remove photo" onClick={() => setImage(null)}>
              <Icon name="x" size={14} stroke={2.6} />
            </button>
          </div>
        )}
        <div className="coach-bar">
          <button type="button" className="coach-cam" aria-label="Add a photo" onClick={() => fileRef.current?.click()}>
            <Icon name="camera" size={20} stroke={2.1} />
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
          <textarea
            rows={1}
            value={text}
            placeholder={image ? "Kya khaya? (optional)" : "Message Coach"}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) {
                e.preventDefault();
                send();
              }
            }}
            aria-label="Message Coach"
          />
          <button type="submit" className="coach-send" disabled={busy || (!text.trim() && !image)} aria-label="Send">
            <Icon name="arrowUp" size={18} stroke={2.8} />
          </button>
        </div>
      </form>
    </div>
  );
}
