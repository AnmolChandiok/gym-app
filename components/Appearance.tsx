"use client";

import { useEffect, useState } from "react";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { Section } from "./ui";

/** Auto follows the iPhone setting; Light and Dark override it on this device. */
export function AppearanceSection() {
  const [t, setT] = useState<Theme>("auto");
  useEffect(() => setT(getTheme()), []);
  useEffect(() => {
    const sync = () => setT(getTheme());
    window.addEventListener("gym-theme", sync);
    return () => window.removeEventListener("gym-theme", sync);
  }, []);
  return (
    <Section title="Appearance" footer="Auto follows your iPhone's Light/Dark setting. Saved on this device.">
      <div className="row">
        <div className="segmented theme-seg" role="radiogroup" aria-label="Appearance">
          {(
            [
              ["auto", "Auto"],
              ["light", "Light"],
              ["dark", "Dark"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="radio"
              aria-checked={t === k}
              className={t === k ? "active" : ""}
              onClick={() => {
                setT(k);
                setTheme(k);
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
    </Section>
  );
}
