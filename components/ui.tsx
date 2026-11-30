"use client";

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
