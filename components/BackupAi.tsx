"use client";

import { useCallback, useEffect, useState } from "react";
import { Section } from "./ui";

/** Dashboard → Backup AI: a second free AI that answers whenever Gemini can't. */
export default function BackupAi({ appKey, onToast }: { appKey: string; onToast: (m: string) => void }) {
  const [st, setSt] = useState<{ set: boolean; source: string | null } | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [test, setTest] = useState<string | null>(null);
  const h = { "content-type": "application/json", "x-app-key": appKey };
  const load = useCallback(() => {
    fetch("/api/admin/backup", { headers: { "x-app-key": appKey }, cache: "no-store" })
      .then((r) => r.json())
      .then(setSt)
      .catch(() => {});
  }, [appKey]);
  useEffect(load, [load]);

  const saveKey = async () => {
    setBusy("save");
    const r = await fetch("/api/admin/backup", { method: "POST", headers: h, body: JSON.stringify({ key }) }).then((x) => x.json()).catch(() => ({ error: "No connection" }));
    setBusy(null);
    if (r.error) return onToast(r.error);
    setKey("");
    onToast("Backup AI is on ✓");
    load();
  };
  const runTest = async () => {
    setBusy("test");
    setTest(null);
    const r = await fetch("/api/admin/backup", { method: "POST", headers: h, body: JSON.stringify({ test: true }) }).then((x) => x.json()).catch(() => ({ error: "No connection" }));
    setBusy(null);
    setTest(r.error ? `Didn't answer: ${r.error}` : `${(r.ms / 1000).toFixed(1)} s · ${String(r.model).replace("backup:", "")} — “${r.reply}”`);
  };

  return (
    <Section
      title="Backup AI"
      footer="When Gemini is busy, out of free requests or slow, the backup AI answers instead, with the same instructions and chat history, for the Coach, notifications, voice notes and plan import. You won't see any difference in the app. Groq is free: about 1,000 requests a day per model, no card."
    >
      <div className="row">
        <div className="grow">
          <div>{st?.set ? "On · Groq" : "Off"}</div>
          <div className="secondary small">{st?.set ? (st.source === "vercel" ? "Key from Vercel" : "Key saved on the server") : "Add a free Groq key to switch it on"}</div>
        </div>
        {st?.set && (
          <button className="btn-tinted" onClick={runTest} disabled={busy !== null}>
            {busy === "test" ? "Asking…" : "Test"}
          </button>
        )}
      </div>
      {test && <div className="row secondary small">{test}</div>}
      {!st?.set && (
        <div className="setup-steps">
          <ol>
            <li>
              Open <b>console.groq.com/keys</b>, sign in with Google, tap <b>Create API Key</b>, copy it.
            </li>
            <li>Paste it here. It&rsquo;s checked with Groq, then stored on the server only.</li>
          </ol>
          <div className="row ai-try">
            <input className="import-source" type="password" autoComplete="off" placeholder="gsk_…" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn-tinted" onClick={saveKey} disabled={busy !== null || key.trim().length < 20}>
              {busy === "save" ? "Checking…" : "Save"}
            </button>
          </div>
        </div>
      )}
    </Section>
  );
}
