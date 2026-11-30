"use client";

import { useEffect, useState } from "react";
import { timeLabel } from "@/lib/plan";
import type { AppState } from "@/lib/types";
import type { Save } from "./App";
import { Section, Switch } from "./ui";

interface N {
  id: string;
  at: number;
  title: string;
  body: string;
  url: string;
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** How many notifications you get, and a preview of today's actual messages. */
export function NotifySection({ s, save, appKey }: { s: AppState; save: Save; appKey: string }) {
  const [list, setList] = useState<N[] | null>(null);
  const [open, setOpen] = useState(false);
  const essentials = s.settings.essentialsOnly;

  useEffect(() => {
    fetch("/api/notify/preview", { headers: { "x-app-key": appKey } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setList(j.notifications))
      .catch(() => {});
  }, [appKey, essentials]);

  const now = new Date().getHours() * 60 + new Date().getMinutes();

  return (
    <Section
      title="Notifications"
      footer="Every message is different for at least 90 days. They skip themselves when the job's already done. Coach tips open the Mukesh sir video they come from."
    >
      <label className="row">
        <div className="grow">
          <div>Essentials only</div>
          <div className="secondary small">{essentials ? "Breakfast, gym, weigh-in, gaps and closing the day" : "Off · about 10 a day, from 6:45 AM to 10:45 PM"}</div>
        </div>
        <Switch label="Essentials only" checked={essentials} onChange={(v) => save({ type: "settings", value: { essentialsOnly: v } })} />
      </label>
      <a className="row" href="/dashboard">
        <span className="grow">Open notifications dashboard</span>
        <span className="secondary small">history, send now</span>
      </a>
      <button className="row" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="grow">Today&apos;s messages</span>
        <span className="secondary">{list ? list.length : "…"}</span>
      </button>
      {open &&
        (list ?? []).map((n) => (
          <div key={n.id} className={`row notif-row ${n.at + 90 <= now ? "past" : ""}`}>
            <span className="notif-time">{timeLabel(hhmm(n.at))}</span>
            <div className="grow">
              <div className="plan-title">{n.title}</div>
              <div className="secondary small">{n.body}</div>
            </div>
          </div>
        ))}
    </Section>
  );
}
