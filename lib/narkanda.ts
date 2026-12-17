import { latestWeight, gymDates } from "./compute";
import { daysBetween } from "./dates";
import type { AppState } from "./types";

/**
 * Narkanda: the 3 km snowy track that beat Anmol. Goal: climb it to the top on 17 Dec 2027.
 * Two tracks: the 6-month milestone (110 kg by July 2027) and the final goal (80 kg).
 * Plain module (no server-only) so the Today card, the widget API and the AI pushes share it.
 */
export const NARKANDA = {
  date: "2027-12-17",
  title: "Narkanda, is baar upar tak",
  trackKm: 3,
  startKg: 147,
  finalKg: 80,
  milestoneKg: 110,
  milestoneDate: "2027-07-31",
  // His own reasons, from the call on 17 Dec 2026 (used by the AI pushes).
  reasons: [
    "Narkanda ka 3 km wala snowy track upar tak chadhna, bina rukke",
    "achhe se chal paana, physically fit hona",
    "sasta kapda bhi fit aaye",
    "girlfriend ke saath woh trip dobara, is baar upar tak",
    "cinematography phir se shuru karna",
  ],
  // The moment that beat him on the track. Used only as fuel to prove it on the track.
  moment: 'Narkanda ke track pe ek stranger ne girlfriend ke saamne hans ke pucha tha "bhaiya upar se ho aaye ho?"',
};

export interface NarkandaView {
  date: string;
  title: string;
  daysLeft: number;
  weight: number;
  weightDate: string | null;
  startKg: number;
  kgLost: number;
  finalKg: number;
  kgLeftFinal: number;
  finalPct: number; // 0..1 of the way from startKg to finalKg
  milestone: {
    kg: number;
    date: string;
    daysLeft: number;
    kgLeft: number;
    pct: number;
    neededPerWeek: number | null; // kg a week to make it in time
    done: boolean;
  };
  gymDaysSinceStart: number; // gym days logged since 17 Dec 2026
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

export function narkandaView(s: AppState, today: string): NarkandaView {
  const w = latestWeight(s);
  const weight = w.weight;
  const kgLost = r1(NARKANDA.startKg - weight);
  const kgLeftFinal = r1(Math.max(0, weight - NARKANDA.finalKg));
  const msLeft = r1(Math.max(0, weight - NARKANDA.milestoneKg));
  const msDays = Math.max(0, daysBetween(today, NARKANDA.milestoneDate));
  const weeks = msDays / 7;
  return {
    date: NARKANDA.date,
    title: NARKANDA.title,
    daysLeft: Math.max(0, daysBetween(today, NARKANDA.date)),
    weight,
    weightDate: w.date,
    startKg: NARKANDA.startKg,
    kgLost,
    finalKg: NARKANDA.finalKg,
    kgLeftFinal,
    finalPct: clamp((NARKANDA.startKg - weight) / (NARKANDA.startKg - NARKANDA.finalKg)),
    milestone: {
      kg: NARKANDA.milestoneKg,
      date: NARKANDA.milestoneDate,
      daysLeft: msDays,
      kgLeft: msLeft,
      pct: clamp((NARKANDA.startKg - weight) / (NARKANDA.startKg - NARKANDA.milestoneKg)),
      neededPerWeek: msLeft > 0 && weeks > 0 ? Math.round((msLeft / weeks) * 100) / 100 : null,
      done: msLeft === 0,
    },
    gymDaysSinceStart: gymDates(s).filter((d) => d >= "2026-12-17").length,
  };
}

/** Ten Narkanda pushes a day, India time. Heavier around the 6 PM hunger and the late evening. */
export const NARKANDA_TIMES = ["06:15", "07:30", "09:15", "11:30", "13:30", "16:00", "17:30", "18:15", "19:00", "21:30"];

/** Used only if Gemini can't write a Narkanda push in time. Roman Hinglish, same rules. */
export function narkandaFallback(v: NarkandaView, i: number): { title: string; body: string } {
  const list = [
    { title: `${v.daysLeft} din. Narkanda.`, body: `"Bhaiya upar se ho aaye ho?" Is baar jawab track pe dena hai. Aaj ka gym abhi lock kar.` },
    { title: `${v.kgLost} kg gaye, ${v.milestone.kgLeft} aur`, body: `110 tak ${v.milestone.daysLeft} din bache. Aaj ki ek galti July ko door karti hai. Protein pehle, bahar ka khana nahi.` },
    { title: "6 baj gaye. Bhookh aayegi.", body: `Office mein hi protein kha le. Bahar ka khana = Narkanda pe phir se rukna. ${v.daysLeft} din bache.` },
    { title: "3 km. Bas 3 km.", body: `Usi track ne tujhe roka tha. ${v.kgLeftFinal} kg kam hue to woh track tera. Shoes pehen, 20 min abhi.` },
    { title: `July: ${v.milestone.kg} kg`, body: v.milestone.neededPerWeek ? `Har hafte ${v.milestone.neededPerWeek} kg chahiye. Excuse ka koi hafta nahi bacha. Aaj ka plan follow kar.` : `110 ka target ab tere haath mein hai. Ruk mat, Narkanda abhi baaki hai.` },
  ];
  return list[i % list.length];
}
