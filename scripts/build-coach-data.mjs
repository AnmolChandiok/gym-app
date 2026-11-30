// Packs Mukesh Gahlot's transcripts (from the mukesh-gahlot-coach-skill repo) into one JSON file
// the Coach API searches. Run: node scripts/build-coach-data.mjs /path/to/mukesh-gahlot-coach
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2];
if (!src) throw new Error("usage: node scripts/build-coach-data.mjs <mukesh-gahlot-coach dir>");
const refs = path.join(src, "references");
const rows = fs.readFileSync(path.join(refs, "index.tsv"), "utf8").trim().split("\n").slice(1);
const out = rows.map((line) => {
  const [date, id, , , title] = line.split("\t");
  const text = fs.readFileSync(path.join(refs, "transcripts", `${id}.txt`), "utf8").split(/\s+/).join(" ").trim();
  return { id, date, title: title.replace(/\s*⧸⧸\s*Mukesh Gahlot\s*$/i, "").trim(), text };
});
fs.mkdirSync("data/coach", { recursive: true });
fs.writeFileSync("data/coach/transcripts.json", JSON.stringify(out));
fs.copyFileSync(path.join(refs, "knowledge.md"), "data/coach/knowledge.md");
console.log(`${out.length} transcripts`);
