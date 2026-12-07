import type { FocusData } from "./types";

/** Days the current streak has run (whole days since it started). */
export function streakDays(f: FocusData | undefined, now = Date.now()): number {
  if (!f?.start) return 0;
  return Math.max(0, Math.floor((now - Date.parse(f.start)) / 86_400_000));
}

const MILESTONES = [1, 3, 7, 14, 21, 30, 45, 60, 90, 120, 180, 365];

/** The next milestone and how far along you are towards it (0..1). */
export function nextMilestone(days: number) {
  const next = MILESTONES.find((m) => m > days) ?? Math.ceil((days + 1) / 100) * 100;
  const prev = [...MILESTONES].reverse().find((m) => m <= days) ?? 0;
  return { next, prev, toNext: next - days, progress: (days - prev) / Math.max(1, next - prev) };
}

/** A short line about where the streak is, for the card and notifications. */
export function streakLabel(days: number) {
  if (days === 0) return "Day 0. Today is the first brick.";
  if (days < 3) return "The first days are the loudest. Hold.";
  if (days < 7) return "Urges get quieter after day 7.";
  if (days < 14) return "Week one done. You're rewiring.";
  if (days < 30) return "Two weeks+. Energy and focus are coming back.";
  if (days < 90) return "This is who you are now. Protect it.";
  return "90+ days. Mind control unlocked.";
}

/** Things that break an urge in the next 90 seconds. */
export const URGE_BREAKERS = [
  "Utho aur room se bahar niklo. Abhi.",
  "Phone doosre room mein rakh do, ulta karke.",
  "Yahin 20 push-ups ya 30 squats maaro.",
  "Muh pe thanda paani, ya thanda shower.",
  "Ek glass paani dheere dheere piyo.",
  "Bahar niklo, 10 minute walk karo.",
  "Kisi dost ko call ya message karo, kuch bhi baat.",
  "Light on karo, table pe baitho, bed pe nahi.",
];

export const STREAK_MILESTONES = MILESTONES;
