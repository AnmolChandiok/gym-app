"use client";

import { useCallback, useEffect, useState } from "react";
import { Section } from "./ui";

type Status = { set: boolean; source?: string; ok?: boolean; error?: string; usage?: { used: number; limit: number | null } | null };

/** Dashboard → Live Activities: real Lock Screen / Dynamic Island tracker through the PushWard app. */
export default function LiveActivities({ appKey, onToast }: { appKey: string; onToast: (m: string) => void }) {
  const [st, setSt] = useState<Status | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const h = { "content-type": "application/json", "x-app-key": appKey };
  const load = useCallback(() => {
    fetch("/api/admin/pushward", { headers: { "x-app-key": appKey }, cache: "no-store" })
      .then((r) => r.json())
      .then(setSt)
      .catch(() => {});
  }, [appKey]);
  useEffect(load, [load]);

  const saveKey = async () => {
    setBusy("save");
    const r = await fetch("/api/admin/pushward", { method: "POST", headers: h, body: JSON.stringify({ key }) }).then((x) => x.json()).catch(() => ({ error: "No connection" }));
    setBusy(null);
    if (r.error) return onToast(r.error);
    setKey("");
    onToast("Live Activities on ✓");
    load();
  };
  const test = async () => {
    setBusy("test");
    onToast("Phone lock karo, Live Activity aa rahi hai…");
    const r = await fetch("/api/push/live-test", { method: "POST", headers: h }).then((x) => x.json()).catch(() => ({ error: "No connection" }));
    setBusy(null);
    onToast(r.error ? r.error : r.steps?.[0]?.via === "pushward" ? "Live Activity test done ✓" : "PushWard didn't answer; sent normal notifications instead");
    load();
  };
  const remove = async () => {
    setBusy("remove");
    await fetch("/api/admin/pushward", { method: "DELETE", headers: h }).catch(() => {});
    setBusy(null);
    load();
  };

  const usage = st?.usage ? `${st.usage.used}${st.usage.limit ? ` / ${st.usage.limit}` : ""} updates this month` : null;
  return (
    <Section
      title="Live Activities"
      footer="A real Blinkit-style tracker on the Lock Screen and Dynamic Island. When you reach Cult it starts, the bar fills for 15 minutes, turns green when the gym day is logged, and goes away after you leave. Works through the free PushWard app (250 updates a month; one gym visit uses about 4)."
    >
      <div className="row">
        <div className="grow">
          <div>{!st ? "…" : st.set ? (st.ok ? "On · PushWard" : "Key saved, but PushWard isn't answering") : "Off"}</div>
          <div className="secondary small">{st?.set ? (st.ok ? usage ?? (st.source === "vercel" ? "Key from Vercel" : "Key saved on the server") : st.error) : "Install PushWard and add its key"}</div>
        </div>
        {st?.set && (
          <button className="btn-tinted" onClick={test} disabled={busy !== null}>
            {busy === "test" ? "Chal raha…" : "🛵 Test"}
          </button>
        )}
      </div>
      {!st?.set && (
        <div className="setup-steps">
          <ol>
            <li>
              App Store se <b>PushWard</b> install karo, khol ke sign in karo (Apple se), notifications <b>Allow</b>.
            </li>
            <li>
              iPhone <b>Settings → PushWard → Live Activities</b> ON.
            </li>
            <li>
              PushWard app mein apni <b>integration key</b> copy karo (Settings / Account mein milti hai).
            </li>
            <li>Yahan paste karo. PushWard se check hota hai, phir sirf server pe save hota hai.</li>
          </ol>
          <div className="row ai-try">
            <input className="import-source" type="password" autoComplete="off" placeholder="PushWard integration key" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn-tinted" onClick={saveKey} disabled={busy !== null || key.trim().length < 16}>
              {busy === "save" ? "Checking…" : "Save"}
            </button>
          </div>
        </div>
      )}
      {st?.set && st.source !== "vercel" && (
        <div className="row">
          <button className="text-btn red" onClick={remove} disabled={busy !== null}>
            Remove key
          </button>
        </div>
      )}
    </Section>
  );
}
