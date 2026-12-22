"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { compressImage } from "@/lib/image";
import type { AppState } from "@/lib/types";
import type { Save } from "./App";
import Icon from "./Icon";
import { ThemeToggle, useSheetDrag } from "./ui";

// Same shapes as lib/coach/chats.ts (kept here so this client file doesn't import server code).
interface CoachMsg {
  id: string;
  role: "user" | "coach";
  text: string;
  at: string;
  img?: boolean;
  voice?: boolean;
  status?: "pending" | "done" | "error";
  model?: string;
  sources?: { id: string; title: string }[];
  log?: { name: string; protein: number; kcal: number; done?: boolean };
}
interface Chat {
  id: string;
  title: string;
  created: string;
  updated: string;
  messages: CoachMsg[];
}
interface ChatMeta {
  id: string;
  title: string;
  updated: string;
  count: number;
  last: string;
  pending?: boolean;
}

const CURRENT = "gym-coach-current";
const SUGGESTIONS = [
  "Aaj ka protein kaise poora karun?",
  "Cheat meal kab le sakta hoon?",
  "Leg day pe knee dard ho to kya karun?",
  "Fat loss ke liye cardio kitna?",
  "Creatine lena chahiye?",
];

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

function when(iso: string) {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  for (const t of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported?.(t)) return t;
  return "";
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

export default function Coach({ s, save, today, appKey }: { s: AppState; save: Save; today: string; appKey: string | null }) {
  const [chat, setChat] = useState<Chat | null>(null);
  // Unsent message survives switching tabs or closing the app, like a chat draft.
  const [text, setTextRaw] = useState(() => {
    try {
      return localStorage.getItem("gym-coach-input") ?? "";
    } catch {
      return "";
    }
  });
  const setText = (v: string | ((t: string) => string)) =>
    setTextRaw((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      try {
        if (next) localStorage.setItem("gym-coach-input", next);
        else localStorage.removeItem("gym-coach-input");
      } catch {}
      return next;
    });
  const [voiceUsed, setVoiceUsed] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [ready, setReady] = useState<boolean | null>(null);
  const [linkKey, setLinkKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const [rec, setRec] = useState<"idle" | "rec" | "busy">("idle");
  const [recSec, setRecSec] = useState(0);
  const localImgs = useRef<Record<string, string>>({});
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: number } | null>(null);
  const headers = useCallback(() => ({ "content-type": "application/json", "x-app-key": appKey ?? "" }), [appKey]);

  const pending = !!chat?.messages.some((m) => m.status === "pending");

  const fetchChat = useCallback(
    async (id: string) => {
      const seen = document.visibilityState === "visible" ? "&seen=1" : "";
      const r = await fetch(`/api/coach?chat=${id}${seen}`, { headers: headers(), cache: "no-store" });
      if (r.status === 404) {
        try {
          localStorage.removeItem(CURRENT);
        } catch {}
        setChat(null);
        return;
      }
      const j = await r.json().catch(() => null);
      if (j?.chat) setChat(j.chat);
    },
    [headers],
  );

  // Open the last conversation (it may have been answered while the app was closed).
  useEffect(() => {
    try {
      localStorage.removeItem("gym-coach-chat"); // old on-phone history
      const id = localStorage.getItem(CURRENT);
      if (id) fetchChat(id).catch(() => {});
    } catch {}
    fetch("/api/coach", { headers: headers() })
      .then((r) => r.json())
      .then((j) => {
        setReady(!!j.ready);
        setLinkKey(j.linkKey ?? "");
      })
      .catch(() => setReady(null));
  }, [fetchChat, headers]);

  useEffect(() => {
    try {
      if (chat) localStorage.setItem(CURRENT, chat.id);
    } catch {}
  }, [chat?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // While an answer is being written on the server, check every 1.5 s; and whenever the app
  // comes back to the front.
  useEffect(() => {
    if (!chat) return;
    const id = chat.id;
    const onVis = () => document.visibilityState === "visible" && fetchChat(id).catch(() => {});
    document.addEventListener("visibilitychange", onVis);
    const t = pending ? window.setInterval(() => document.visibilityState === "visible" && fetchChat(id).catch(() => {}), 1000) : 0;
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (t) clearInterval(t);
    };
  }, [chat?.id, pending, fetchChat]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = chat?.messages.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [count, pending]);

  const post = async (body: Record<string, unknown>) => {
    setSending(true);
    setErr(null);
    try {
      const r = await fetch("/api/coach", { method: "POST", headers: headers(), body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (j.chat) setChat(j.chat);
      if (!r.ok) throw new Error(j.error || "Couldn't send. Check your connection and try again.");
      return j.chat as Chat;
    } finally {
      setSending(false);
    }
  };

  const send = async (q?: string, opts: { voice?: boolean } = {}) => {
    const body = (q ?? text).trim();
    if ((!body && !image) || sending || pending) return;
    const img = image;
    const voice = opts.voice ?? voiceUsed;
    setText("");
    setImage(null);
    setVoiceUsed(false);
    try {
      const c = await post({ chat: chat?.id, text: body, image: img ?? undefined, voice });
      if (img && c) {
        const mine = [...c.messages].reverse().find((m) => m.role === "user");
        if (mine) localImgs.current[mine.id] = img;
      }
    } catch (e) {
      // Put it back so nothing typed is lost.
      setText(body);
      setImage(img);
      setErr((e as Error).message);
    }
  };

  const retry = (msgId: string) => post({ chat: chat?.id, retry: msgId }).catch((e) => setErr((e as Error).message));

  const logFood = async (m: CoachMsg) => {
    if (!m.log || m.log.done || !chat) return;
    const food = s.food[today] ?? [];
    const t = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
    save({ type: "food", date: today, value: [...food, { id: Math.random().toString(36).slice(2, 10), name: m.log.name, protein: m.log.protein, kcal: m.log.kcal, t }] });
    setChat({ ...chat, messages: chat.messages.map((x) => (x.id === m.id ? { ...x, log: { ...x.log!, done: true } } : x)) });
    fetch("/api/coach", { method: "PATCH", headers: headers(), body: JSON.stringify({ chat: chat.id, msg: m.id, logged: true }) }).catch(() => {});
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { dataUrl } = await compressImage(f, 1024, 0.7);
      setImage(dataUrl);
    } catch {
      setErr("Couldn't read that photo.");
    }
  };

  // ---------- Voice dictation: record, then Gemini writes it out (Hinglish-friendly) ----------
  const stopRec = () => recRef.current?.mr.state === "recording" && recRef.current.mr.stop();
  const startRec = async () => {
    if (rec !== "idle") return stopRec();
    setErr(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErr("Voice isn't supported in this browser. Use the 🎤 on your keyboard instead.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setErr("Microphone is blocked. On iPhone: Settings → Safari → Microphone → Allow (or Ask).");
      return;
    }
    const mime = pickMime();
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = async () => {
      const r = recRef.current;
      recRef.current = null;
      if (r) clearInterval(r.timer);
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: (mr.mimeType || mime || "audio/mp4").split(";")[0] });
      if (blob.size < 1500) {
        setRec("idle");
        return;
      }
      setRec("busy");
      try {
        const audio = await blobToDataUrl(blob);
        const res = await fetch("/api/coach/transcribe", { method: "POST", headers: headers(), body: JSON.stringify({ audio }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || "Couldn't understand that. Try again.");
        if (j.text) {
          setText((t) => (t ? `${t.trimEnd()} ${j.text}` : j.text));
          setVoiceUsed(true);
          requestAnimationFrame(() => taRef.current?.focus());
        } else setErr("Didn't catch anything. Try again a bit closer to the phone.");
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setRec("idle");
      }
    };
    mr.start(250);
    setRecSec(0);
    const timer = window.setInterval(() => {
      setRecSec((x) => {
        if (x + 1 >= 60) stopRec();
        return x + 1;
      });
    }, 1000);
    recRef.current = { mr, stream, chunks, timer };
    setRec("rec");
  };
  useEffect(
    () => () => {
      const r = recRef.current;
      if (r) {
        clearInterval(r.timer);
        r.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );

  const imgSrc = (id: string) => localImgs.current[id] ?? `/api/coach/image?id=${id}&key=${encodeURIComponent(linkKey)}`;
  const newChat = () => {
    setChat(null);
    setActionsFor(null);
    try {
      localStorage.removeItem(CURRENT);
    } catch {}
  };
  const busy = sending || pending;

  return (
    <div className="coach">
      <header className="nav-large">
        <div className="grow">
          <p className="eyebrow">Mukesh sir style · Gemini</p>
          <h1>Coach</h1>
          <p className="nav-sub">Knows your plan, your logs and 610 of his videos</p>
        </div>
        <button className="theme-toggle" onClick={() => setHistory(true)} aria-label="Chat history" title="History">
          <Icon name="clockBack" size={19} stroke={2.2} />
        </button>
        {chat && (
          <button className="theme-toggle" onClick={newChat} aria-label="New chat" title="New chat">
            <Icon name="plus" size={20} stroke={2.4} />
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

      {!chat ? (
        <div className="coach-empty">
          <span className="coach-avatar big">
            <Icon name="sparkle" size={28} stroke={2.2} />
          </span>
          <p>Dosto, poocho kuch bhi: diet, workout, pain, supplements. Khane ki photo bhejo ya 🎤 dabake bolo.</p>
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
          {chat.messages.map((m, i) => {
            const isLastUser = m.role === "user" && !chat.messages.slice(i + 1).some((x) => x.role === "user");
            return (
              <div key={m.id} className={`bubble-row ${m.role}`}>
                {m.role === "coach" && (
                  <span className="coach-avatar">
                    <Icon name="sparkle" size={15} stroke={2.4} />
                  </span>
                )}
                <div className="bubble-col">
                  {m.status === "pending" ? (
                    <div className="bubble coach typing" aria-label="Coach is typing">
                      <i />
                      <i />
                      <i />
                    </div>
                  ) : (
                    <div
                      className={`bubble ${m.role} ${m.status === "error" ? "error" : ""}`}
                      onClick={() => m.role === "user" && setActionsFor(actionsFor === m.id ? null : m.id)}
                    >
                      {m.img && <img src={imgSrc(m.id)} alt="Your photo" />}
                      {m.text && (
                        <div className="bubble-text">
                          <Rich text={m.text} />
                        </div>
                      )}
                      {m.log && (
                        <button className={`coach-log ${m.log.done ? "done" : ""}`} onClick={() => logFood(m)} disabled={m.log.done}>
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
                  )}
                  {m.role === "coach" && m.status === "error" && (
                    <button className="msg-action" onClick={() => retry(m.id)} disabled={busy}>
                      <Icon name="retry" size={14} stroke={2.4} /> Retry
                    </button>
                  )}
                  {m.role === "coach" && m.status === "done" && i === chat.messages.length - 1 && (
                    <button className="msg-action subtle" onClick={() => retry(m.id)} disabled={busy}>
                      <Icon name="retry" size={14} stroke={2.4} /> Regenerate
                    </button>
                  )}
                  {m.role === "user" && actionsFor === m.id && (
                    <div className="msg-actions">
                      <button className="msg-action" disabled={busy} onClick={() => (setActionsFor(null), send(m.text || "Yeh photo dekho."))}>
                        <Icon name="retry" size={14} stroke={2.4} /> Resend
                      </button>
                      <button
                        className="msg-action"
                        onClick={() => {
                          setText(m.text);
                          setActionsFor(null);
                          requestAnimationFrame(() => taRef.current?.focus());
                        }}
                      >
                        Edit
                      </button>
                      <button className="msg-action" onClick={() => (navigator.clipboard?.writeText(m.text).catch(() => {}), setActionsFor(null))}>
                        Copy
                      </button>
                    </div>
                  )}
                  {m.role === "user" && (isLastUser || actionsFor === m.id) && (
                    <span className="msg-meta">
                      {m.voice ? "🎤 " : ""}
                      {when(m.at)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {pending && <p className="coach-bg-note">Writing… you can close the app, the answer will be here (and you&rsquo;ll get a notification).</p>}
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
        {err && (
          <button type="button" className="coach-err" onClick={() => setErr(null)}>
            {err}
          </button>
        )}
        {image && (
          <div className="coach-attach">
            <img src={image} alt="Photo to send" />
            <button type="button" className="icon-btn tint" aria-label="Remove photo" onClick={() => setImage(null)}>
              <Icon name="x" size={14} stroke={2.6} />
            </button>
          </div>
        )}
        <div className={`coach-bar ${rec === "rec" ? "recording" : ""}`}>
          <button type="button" className="coach-cam" aria-label="Add a photo" onClick={() => fileRef.current?.click()} disabled={rec !== "idle"}>
            <Icon name="camera" size={20} stroke={2.1} />
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
          {rec === "rec" ? (
            <div className="rec-live" aria-live="polite">
              <span className="rec-dot" /> Listening… {Math.floor(recSec / 60)}:{String(recSec % 60).padStart(2, "0")}
              <small>tap ■ to finish</small>
            </div>
          ) : (
            <textarea
              ref={taRef}
              rows={1}
              value={text}
              placeholder={rec === "busy" ? "Writing what you said…" : image ? "Kya khaya? (optional)" : "Message Coach"}
              disabled={rec === "busy"}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  send();
                }
              }}
              aria-label="Message Coach"
            />
          )}
          {!text.trim() && !image && rec !== "busy" ? (
            <button type="button" className={`coach-mic ${rec === "rec" ? "on" : ""}`} onClick={startRec} aria-label={rec === "rec" ? "Stop recording" : "Speak"}>
              <Icon name={rec === "rec" ? "stop" : "mic"} size={19} stroke={2.2} />
            </button>
          ) : (
            <button type="submit" className="coach-send" disabled={busy || rec !== "idle"} aria-label="Send">
              {rec === "busy" ? <span className="spin" /> : <Icon name="arrowUp" size={18} stroke={2.8} />}
            </button>
          )}
        </div>
      </form>

      {history && (
        <HistorySheet
          appKey={appKey}
          current={chat?.id}
          onClose={() => setHistory(false)}
          onOpen={(id) => {
            setHistory(false);
            setActionsFor(null);
            fetchChat(id).catch(() => {});
          }}
          onDeleted={(id) => chat?.id === id && newChat()}
        />
      )}
    </div>
  );
}

function HistorySheet({
  appKey,
  current,
  onClose,
  onOpen,
  onDeleted,
}: {
  appKey: string | null;
  current?: string;
  onClose: () => void;
  onOpen: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const drag = useSheetDrag(onClose);
  const [list, setList] = useState<ChatMeta[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    fetch("/api/coach?chats=1", { headers: { "x-app-key": appKey ?? "" }, cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setList(j.chats ?? []))
      .catch(() => setList([]));
  }, [appKey]);
  const del = async (id: string) => {
    if (!confirm("Delete this chat?")) return;
    setList((l) => l?.filter((c) => c.id !== id) ?? null);
    await fetch(`/api/coach?chat=${id}`, { method: "DELETE", headers: { "x-app-key": appKey ?? "" } }).catch(() => {});
    onDeleted(id);
  };
  const shown = (list ?? []).filter((c) => !q || `${c.title} ${c.last}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" ref={drag.ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" {...drag.handle} />
        <div className="sheet-nav" {...drag.handle}>
          <span style={{ width: 60 }} />
          <b>History</b>
          <button className="text-btn strong" onClick={onClose}>
            Done
          </button>
        </div>
        <input className="history-search" type="search" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} />
        {list === null ? (
          <p className="empty">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="empty">{q ? "No chats match." : "No chats yet. Ask the coach something!"}</p>
        ) : (
          <div className="group">
            {shown.map((c) => (
              <div key={c.id} className={`row history-row ${c.id === current ? "current" : ""}`}>
                <button className="grow history-open" onClick={() => onOpen(c.id)}>
                  <b>
                    {c.pending && <span className="rec-dot" aria-label="Answering" />}
                    {c.title}
                  </b>
                  <small>{c.last}</small>
                </button>
                <span className="history-when">{when(c.updated)}</span>
                <button className="icon-btn" aria-label={`Delete ${c.title}`} onClick={() => del(c.id)}>
                  <Icon name="trash" size={17} stroke={2} />
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="section-foot center">Every chat is saved on your server, so it&rsquo;s the same on all your devices.</p>
      </div>
    </div>
  );
}
