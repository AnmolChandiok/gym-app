"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTheme, setTheme } from "@/lib/theme";
import Icon, { type IconKey } from "./Icon";

/** iOS grouped section: small header, rounded inset card, optional footer. */
export function Section({
  title,
  action,
  footer,
  children,
  className = "",
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`section ${className}`}>
      {(title || action) && (
        <div className="section-head">
          <span>{title}</span>
          {action}
        </div>
      )}
      <div className="group">{children}</div>
      {footer && <p className="section-foot">{footer}</p>}
    </section>
  );
}

/** Coloured rounded-square icon, like the Settings app. */
export function Tile({ icon, tint, size = 30 }: { icon: IconKey; tint: string; size?: number }) {
  return (
    <span className="tile" style={{ background: `var(${tint})`, width: size, height: size }}>
      <Icon name={icon} size={size * 0.6} stroke={2.2} />
    </span>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="switch"
      aria-label={label}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

export function Stepper({ onMinus, onPlus, label }: { onMinus: () => void; onPlus: () => void; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button onClick={onMinus} aria-label={`Less ${label}`}>
        <Icon name="minus" size={16} stroke={2.5} />
      </button>
      <span className="stepper-sep" />
      <button onClick={onPlus} aria-label={`More ${label}`}>
        <Icon name="plus" size={16} stroke={2.5} />
      </button>
    </div>
  );
}

export interface Ring {
  value: number; // 0..1+ (over 1 laps)
  color: string; // css var name
}

/** Concentric activity-style rings. */
export function Rings({ rings, size = 132, stroke = 15 }: { rings: Ring[]; size?: number; stroke?: number }) {
  const gap = 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rings" aria-hidden="true">
      {rings.map((r, i) => {
        const radius = size / 2 - stroke / 2 - i * (stroke + gap);
        const c = 2 * Math.PI * radius;
        const v = Math.max(0, Math.min(r.value, 1));
        return (
          <g key={i} transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={`var(${r.color})`} strokeOpacity={0.22} strokeWidth={stroke} />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={`var(${r.color})`}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${c * v} ${c}`}
              style={{ transition: "stroke-dasharray .6s cubic-bezier(.2,.8,.2,1)" }}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function Pill({ mode }: { mode: string }) {
  return <span className={`pill pill-${mode}`}>{mode}</span>;
}

/** Round dark button with a diagonal arrow, used on cards. */
export function ArrowBtn({ onClick, label, light }: { onClick?: () => void; label: string; light?: boolean }) {
  return (
    <button className={`arrow-btn ${light ? "light" : ""}`} onClick={onClick} aria-label={label}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 17 17 7M8 7h9v9" />
      </svg>
    </button>
  );
}

/** Progress bar whose unfilled part is hatched. */
export function HatchBar({ value, className = "" }: { value: number; className?: string }) {
  return (
    <div className={`hbar ${className}`}>
      <div className="hbar-fill" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
      <div className="hbar-rest" />
    </div>
  );
}

/** Small circular progress ring. */
export function MiniRing({ value, size = 44, stroke = 6 }: { value: number; size?: number; stroke?: number }) {
  const r = size / 2 - stroke / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="mini-ring">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--lime)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * v} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dasharray .6s" }}
      />
    </svg>
  );
}

/** Vertical rounded bars with hatched target columns behind them. */
export function BarChart({
  bars,
  max,
  target,
  labels,
}: {
  bars: { value: number; highlight?: boolean; future?: boolean }[];
  max: number;
  target?: number;
  labels: [string, string];
}) {
  const H = 140;
  return (
    <div className="barchart">
      <div className="barchart-y">
        <span>{Math.round(max)}</span>
        {target !== undefined && <span style={{ bottom: `${(target / max) * 100}%` }}>{Math.round(target)}</span>}
        <span style={{ bottom: 0 }}>0</span>
      </div>
      <div className="barchart-plot" style={{ height: H }}>
        {target !== undefined && <div className="barchart-target" style={{ bottom: `${(target / max) * 100}%` }} />}
        {bars.map((b, i) => (
          <div key={i} className="barchart-col">
            <div className="barchart-bg" />
            <div
              className={`barchart-bar ${b.highlight ? "hi" : ""} ${b.future ? "future" : ""}`}
              style={{ height: `${Math.max(b.value > 0 ? 8 : 0, Math.min(1, b.value / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="barchart-x">
        <span>{labels[0]}</span>
        <span className="barchart-dash" />
        <span>{labels[1]}</span>
      </div>
    </div>
  );
}

/** Horizontal "range" bars: a solid pill for the value, hatched for the rest of the target. */
export function RangeBars({ rows }: { rows: { label: string; sub: string; value: number; color: string }[] }) {
  return (
    <div className="ranges">
      {rows.map((r) => (
        <div key={r.label} className="range-row">
          <div className="range-track">
            <div className="range-fill" style={{ width: `${Math.max(0.08, Math.min(1, r.value)) * 100}%`, background: `var(${r.color})` }} />
          </div>
          <div className="range-label">
            <span>{r.label}</span>
            <small>{r.sub}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * iOS-style swipe-down-to-close for bottom sheets. Spread `handle` on the grabber/header,
 * put `ref` on the sheet. Drags past 120 px (or a quick flick) close it.
 */
export function useSheetDrag(onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  // While a sheet is open the page behind it doesn't scroll (keeps iOS from jumping when typing).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("sheet-open");
    // Esc closes the sheet (keyboards on computers and iPads).
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      root.classList.remove("sheet-open");
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const start = useRef<{ y: number; t: number } | null>(null);
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, input, select, textarea")) return;
    start.current = { y: e.clientY, t: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (ref.current) ref.current.style.transition = "none";
  }, []);
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!start.current || !ref.current) return;
    const dy = Math.max(0, e.clientY - start.current.y);
    ref.current.style.transform = `translateY(${dy}px)`;
  }, []);
  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!start.current || !ref.current) return;
      const dy = Math.max(0, e.clientY - start.current.y);
      const v = dy / Math.max(1, performance.now() - start.current.t);
      start.current = null;
      const el = ref.current;
      el.style.transition = "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)";
      if (dy > 120 || v > 0.6) {
        el.style.transform = "translateY(100%)";
        setTimeout(onClose, 220);
      } else el.style.transform = "";
    },
    [onClose],
  );
  return { ref, handle: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}

/**
 * A date that reads "Mon, 30 Nov 2026" in every browser, with the phone's or browser's own date
 * picker underneath (the real <input type="date"> covers it, invisible, so a tap opens it).
 */
export function DateField({
  value,
  onChange,
  max,
  label,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  max?: string;
  label: string;
  className?: string;
}) {
  const d = value ? new Date(`${value}T00:00:00Z`) : null;
  const part = (o: Intl.DateTimeFormatOptions) => d!.toLocaleDateString("en-IN", { ...o, timeZone: "UTC" });
  const text = d ? `${part({ weekday: "short" })}, ${part({ day: "numeric" })} ${part({ month: "short" })} ${part({ year: "numeric" })}` : "Choose a date";
  return (
    <span className={`date-field ${className}`}>
      <span className="date-text">{text}</span>
      <Icon name="calendar" size={16} stroke={2.2} />
      <input type="date" aria-label={label} value={value} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </span>
  );
}

/** One-tap Light/Dark switch for the header. Auto (follow the phone) stays in Progress → Appearance. */
export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => {
    const t = getTheme();
    setDark(t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches));
  }, []);
  if (dark === null) return <span className="theme-toggle" aria-hidden="true" />;
  const flip = () => {
    const root = document.documentElement;
    root.classList.add("theme-anim");
    setTheme(dark ? "light" : "dark");
    setDark(!dark);
    window.setTimeout(() => root.classList.remove("theme-anim"), 450);
  };
  return (
    <button className="theme-toggle" onClick={flip} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
      <Icon name={dark ? "sun" : "moon"} size={19} stroke={2.2} />
    </button>
  );
}
