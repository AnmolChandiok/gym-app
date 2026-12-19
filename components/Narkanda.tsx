"use client";

import { useEffect, useState } from "react";
import { NARKANDA, narkandaView } from "@/lib/narkanda";
import type { AppState } from "@/lib/types";

type Line = { title: string; body: string; at: number } | null;

/** Live countdown to 17 Dec 2027 00:00 India time, ticking every second. */
function useCountdown(target: string) {
  const end = Date.parse(`${target}T00:00:00+05:30`);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, end - now);
  const d = Math.floor(left / 86_400_000);
  const h = Math.floor((left % 86_400_000) / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const sec = Math.floor((left % 60_000) / 1000);
  return { d, h, m, sec };
}

const pad = (n: number) => String(n).padStart(2, "0");

function Track({ label, value, left, sub }: { label: string; value: number; left: string; sub: string }) {
  return (
    <div className="nk-track">
      <div className="nk-track-head">
        <span>{label}</span>
        <b>{left}</b>
      </div>
      <div className="nk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={label}>
        <i style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <p>{sub}</p>
    </div>
  );
}

/** The Narkanda card at the top of Today: countdown, both weight tracks and the latest AI push. */
export default function NarkandaCard({ s, today, appKey }: { s: AppState; today: string; appKey: string }) {
  const v = narkandaView(s, today);
  const c = useCountdown(NARKANDA.date);
  const [line, setLine] = useState<Line>(null);

  useEffect(() => {
    fetch(`/api/summary?t=${Date.now()}`, { headers: { "x-app-key": appKey }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.narkanda?.line && setLine(j.narkanda.line))
      .catch(() => {});
  }, [appKey]);

  const ms = v.milestone;
  return (
    <section className="nk" id="narkanda" aria-label="Narkanda countdown">
      <div className="nk-peaks" aria-hidden="true">
        <svg viewBox="0 0 360 90" preserveAspectRatio="none">
          <path d="M0 90 L70 34 L110 58 L170 8 L230 56 L270 30 L360 90 Z" fill="rgba(255,255,255,0.06)" />
          <path d="M150 24 L170 8 L190 24 L178 20 L170 26 L162 20 Z" fill="rgba(255,255,255,0.35)" />
          <path d="M0 90 C 90 70, 150 60, 170 30" stroke="var(--lime)" strokeWidth="2" strokeDasharray="4 5" fill="none" />
        </svg>
      </div>
      <p className="nk-eyebrow">{NARKANDA.title} · 17 Dec 2027</p>
      <div className="nk-clock" role="timer" aria-label={`${c.d} days, ${c.h} hours, ${c.m} minutes left`}>
        <div><b>{c.d}</b><span>din</span></div>
        <div><b>{pad(c.h)}</b><span>ghante</span></div>
        <div><b>{pad(c.m)}</b><span>min</span></div>
        <div><b>{pad(c.sec)}</b><span>sec</span></div>
      </div>
      <Track
        label={`July 2027 · ${ms.kg} kg`}
        value={ms.pct}
        left={ms.done ? "Ho gaya ✓" : `${ms.kgLeft} kg baaki`}
        sub={ms.done ? "110 cross. Ab Narkanda." : `${ms.daysLeft} din${ms.neededPerWeek ? ` · ${ms.neededPerWeek} kg / hafta chahiye` : ""}`}
      />
      <Track
        label={`Is saal · 30 kg aur → ${v.year.kg} kg`}
        value={v.year.pct}
        left={v.year.done ? "Ho gaya ✓" : `${v.year.kgLeft} kg baaki`}
        sub={v.year.done ? "30 kg gaye. Comfortable mat hona." : `${v.year.kgDone} of 30 kg · ${v.year.daysLeft} din${v.year.neededPerWeek ? ` · ${v.year.neededPerWeek} kg / hafta` : ""}`}
      />
      <Track
        label={`Final · ${v.finalKg} kg`}
        value={v.finalPct}
        left={`${v.kgLeftFinal} kg baaki`}
        sub={`${v.kgLost} kg gaye (${v.startKg} → ${v.weight} kg)${v.weightDate ? "" : " · weigh-in daalo"}`}
      />
      <blockquote className="nk-line">
        {line ? (
          <>
            <b>{line.title}</b>
            <span>{line.body}</span>
          </>
        ) : (
          <>
            <b>&ldquo;Bhaiya, upar se ho aaye ho?&rdquo;</b>
            <span>Is baar jawab track pe denge. Upar tak.</span>
          </>
        )}
      </blockquote>
    </section>
  );
}
