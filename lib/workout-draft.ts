"use client";

import type { WorkoutLog } from "./types";

/**
 * The workout you're logging lives here on the phone from the first tap, like an unsent chat
 * message: it survives Safari closing, the sheet being swiped away, no signal, or a reload.
 * `synced` turns true once the server has the same version.
 */
export interface WorkoutDraft extends WorkoutLog {
  at: number; // ms, last change
  synced: boolean;
}

const PREFIX = "gym-workout-draft:";

export function readDraft(date: string): WorkoutDraft | null {
  try {
    const raw = localStorage.getItem(PREFIX + date);
    return raw ? (JSON.parse(raw) as WorkoutDraft) : null;
  } catch {
    return null;
  }
}

export function writeDraft(date: string, d: WorkoutDraft) {
  try {
    localStorage.setItem(PREFIX + date, JSON.stringify(d));
  } catch {}
}

/** Mark synced only if nothing changed since that version was sent. */
export function markSynced(date: string, at: number) {
  const d = readDraft(date);
  if (d && d.at === at) writeDraft(date, { ...d, synced: true });
}

export function clearDraft(date: string) {
  try {
    localStorage.removeItem(PREFIX + date);
  } catch {}
}

/** Drafts the server hasn't confirmed yet (e.g. saved with no signal). */
export function unsyncedDrafts(): [string, WorkoutDraft][] {
  const out: [string, WorkoutDraft][] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const d = readDraft(k.slice(PREFIX.length));
      if (d && !d.synced) out.push([k.slice(PREFIX.length), d]);
    }
  } catch {}
  return out;
}

/** What gets stored as the session: sets with reps (ticks kept), pain, note. */
export function toLog(d: Pick<WorkoutDraft, "day" | "mode" | "sets" | "pain" | "note">): WorkoutLog {
  const kept = Object.fromEntries(
    Object.entries(d.sets)
      .map(([k, v]) => [k, v.filter((x) => x.reps > 0)] as const)
      .filter(([, v]) => v.length > 0),
  );
  return { day: d.day, mode: d.mode, sets: kept, pain: d.pain, note: d.note || undefined };
}
