import "server-only";
import fs from "node:fs";
import path from "node:path";
import SYN from "./syn.json";

/** One of Mukesh Gahlot's videos, with its auto-caption transcript (mostly Hindi). */
export interface Video {
  id: string;
  date: string;
  title: string;
  text: string;
}

let cache: Video[] | null = null;
function videos(): Video[] {
  if (!cache) cache = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/coach/transcripts.json"), "utf8")) as Video[];
  return cache;
}

let knowledgeCache: string | null = null;
export function knowledge(): string {
  if (knowledgeCache === null) knowledgeCache = fs.readFileSync(path.join(process.cwd(), "data/coach/knowledge.md"), "utf8");
  return knowledgeCache;
}

const syn = SYN as Record<string, string[]>;
const STOP = new Set(
  "a an the is are am i me my you your to of in on for and or but do does did kya hai hain ho main mai mera meri mujhe se ko ka ki ke ye yeh woh wo kaise kese kitna kitne kab kyu kyun sir bhai please what how why when which should can with without".split(" "),
);

function termsFor(word: string): string[] {
  const w = word.toLowerCase();
  return [w, ...(syn[w] ?? []), ...(syn[w.replace(/s$/, "")] ?? [])];
}

/**
 * The same scoring as the skill's scripts/search.py: a title hit is worth 5, each transcript
 * hit 0.5 (capped), and videos that match every word win.
 */
export function searchVideos(query: string, top = 3): Video[] {
  const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return [];
  const scored: { score: number; v: Video }[] = [];
  for (const v of videos()) {
    const title = v.title.toLowerCase();
    const low = v.text.toLowerCase();
    let score = 0;
    const hits = new Set<string>();
    for (const w of words) {
      const ts = termsFor(w);
      const inTitle = ts.some((t) => title.includes(t));
      let count = 0;
      for (const t of ts) for (let i = low.indexOf(t); i >= 0 && count < 10; i = low.indexOf(t, i + t.length)) count++;
      if (inTitle) score += 5;
      score += Math.min(count, 10) * 0.5;
      if (inTitle || count) hits.add(w);
    }
    if (hits.size) scored.push({ score: score * (hits.size / words.length), v });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .filter((s) => s.score >= 2)
    .slice(0, top)
    .map((s) => s.v);
}
