// Narkanda countdown for Scriptable: days, hours, minutes and seconds, ticking live on the widget.
// Needs no password and no internet. Small, Medium and Lock Screen sizes.
// 1. Scriptable → + → paste → name it "Countdown" → ▶ once.
// 2. Home Screen → Edit → + → Scriptable → Small → Add → long-press → Edit Widget → Script: Countdown.

const TARGET = new Date("2027-12-17T00:00:00+05:30"); // Narkanda
// ---------- 10 looks: one a day, changes at midnight ----------
// The layout stays the same; the accent colour, the background tint and the tagline change.
const LOOKS = [
  { a: "#E5484D", b: "#FF6B5E", bg: ["#1C1C1F", "#101012", "#060607"], tag: "IS BAAR UPAR TAK" },
  { a: "#FF6B5E", b: "#FFB199", bg: ["#211816", "#120D0C", "#070505"], tag: "3 KM. BINA RUKE." },
  { a: "#8EB5D6", b: "#C9DDEB", bg: ["#171A1E", "#0E1013", "#060708"], tag: "THANDI HAWA, GARAM IRAADA" },
  { a: "#E9A23B", b: "#F5C77A", bg: ["#1E1A14", "#110F0B", "#070605"], tag: "AAJ KA DIN TERA" },
  { a: "#F2EFE8", b: "#CFCAC0", bg: ["#1D1D1D", "#111111", "#060606"], tag: "NOT IN THE BLOOD" },
  { a: "#E8455C", b: "#F28A97", bg: ["#1F1416", "#120B0D", "#070405"], tag: "EK REP ZYADA" },
  { a: "#9CC9E8", b: "#D2E8F5", bg: ["#151A1F", "#0C1014", "#050709"], tag: "SNOW TAK CHAL" },
  { a: "#D89466", b: "#E9B892", bg: ["#1E1915", "#110E0B", "#070605"], tag: "NO ZERO DAYS" },
  { a: "#A496FF", b: "#C7BEFF", bg: ["#18161F", "#0E0D13", "#060509"], tag: "KAL SE BEHTAR" },
  { a: "#CBB994", b: "#E6DAC0", bg: ["#1C1B17", "#10100D", "#060605"], tag: "DHEERE, PAR ROZ" },
];
const LOOK = LOOKS[Math.floor((Date.now() + 19800000) / 86400000) % LOOKS.length];

const C = {
  bone: new Color("#F2EFE8"), red: new Color(LOOK.a), ember: new Color(LOOK.b),
  dim: new Color("#FFFFFF", 0.62), faint: new Color("#FFFFFF", 0.32), track: new Color("#FFFFFF", 0.12),
};
const START = new Date("2026-12-17T00:00:00+05:30");

function nextMidnight() {
  const m = new Date();
  m.setHours(24, 0, 0, 0);
  return m;
}
/** Whole days left after tonight's midnight; the clock part ticks down to midnight. */
function daysAfterTonight() {
  return Math.max(0, Math.round((TARGET - nextMidnight()) / 86400000));
}
function backdrop(w) {
  const g = new LinearGradient();
  g.colors = LOOK.bg.map((c) => new Color(c));
  g.locations = [0, 0.55, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
}
function text(stack, s, size, color, font) {
  const t = stack.addText(String(s));
  t.font = font || Font.heavySystemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}
function clock(stack, size, color) {
  const t = stack.addDate(nextMidnight());
  t.applyTimerStyle();
  t.font = Font.boldMonospacedSystemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  return t;
}
function bar(value, w, h) {
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const p = new Path();
  p.addRoundedRect(new Rect(0, 0, w, h), h / 2, h / 2);
  dc.addPath(p);
  dc.setFillColor(C.track);
  dc.fillPath();
  const q = new Path();
  q.addRoundedRect(new Rect(0, 0, Math.max(h, w * value), h), h / 2, h / 2);
  dc.addPath(q);
  dc.setFillColor(C.red);
  dc.fillPath();
  return dc.getImage();
}
const passed = () => Math.max(0, Math.min(1, (Date.now() - START) / (TARGET - START)));

function small() {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(14, 14, 14, 14);
  const top = w.addStack();
  text(top, "NARKANDA", 11, C.bone);
  top.addSpacer();
  const dot = top.addStack();
  dot.size = new Size(7, 7);
  dot.cornerRadius = 3.5;
  dot.backgroundColor = C.red;
  w.addSpacer();
  const big = w.addStack();
  big.bottomAlignContent();
  text(big, daysAfterTonight(), 40, Color.white());
  big.addSpacer(4);
  text(big, "din", 13, C.dim, Font.boldSystemFont(13));
  const r = w.addStack();
  clock(r, 20, C.red);
  r.addSpacer(4);
  text(r, "ghante", 11, C.dim, Font.semiboldSystemFont(11));
  r.addSpacer();
  w.addSpacer(8);
  const b = w.addStack();
  b.addImage(bar(passed(), 130, 4)).imageSize = new Size(130, 4);
  w.addSpacer(4);
  text(w, "17·12·2027 · upar tak", 10, C.faint, Font.semiboldSystemFont(10));
  return w;
}

function medium() {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(16, 18, 16, 18);
  const top = w.addStack();
  text(top, `NARKANDA · ${LOOK.tag}`, 12, C.bone);
  top.addSpacer();
  text(top, "17·12·2027", 11, C.dim, Font.boldMonospacedSystemFont(11));
  w.addSpacer();
  const row = w.addStack();
  row.bottomAlignContent();
  text(row, daysAfterTonight(), 54, Color.white());
  row.addSpacer(6);
  const col = row.addStack();
  col.layoutVertically();
  text(col, "din", 15, C.dim, Font.boldSystemFont(15));
  clock(col, 26, C.red);
  row.addSpacer();
  w.addSpacer();
  const b = w.addStack();
  b.addImage(bar(passed(), 300, 5)).imageSize = new Size(300, 5);
  w.addSpacer(5);
  text(w, "Giving up is not in the blood, sir.", 12, C.dim, Font.semiboldSystemFont(12));
  return w;
}

function large() {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(20, 20, 20, 20);
  const top = w.addStack();
  text(top, "NARKANDA", 13, C.bone);
  top.addSpacer();
  text(top, "17·12·2027", 12, C.dim, Font.boldMonospacedSystemFont(12));
  w.addSpacer(4);
  text(w, LOOK.tag, 13, C.dim, Font.semiboldSystemFont(13));
  w.addSpacer();
  const row = w.addStack();
  row.bottomAlignContent();
  text(row, daysAfterTonight(), 96, Color.white());
  row.addSpacer(8);
  text(row, "din", 22, C.dim, Font.boldSystemFont(22));
  row.addSpacer();
  const c = w.addStack();
  clock(c, 40, C.red);
  c.addSpacer(8);
  text(c, "ghante · min · sec", 13, C.dim, Font.semiboldSystemFont(13));
  c.addSpacer();
  w.addSpacer();
  const b = w.addStack();
  b.addImage(bar(passed(), 300, 6)).imageSize = new Size(300, 6);
  w.addSpacer(6);
  text(w, "Giving up is not in the blood, sir.", 14, C.bone, Font.boldSystemFont(14));
  return w;
}

function lockRect() {
  const w = new ListWidget();
  const a = w.addStack();
  text(a, `Narkanda ${daysAfterTonight()} din`, 14, Color.white(), Font.boldSystemFont(14));
  a.addSpacer();
  const b = w.addStack();
  clock(b, 20, Color.white());
  b.addSpacer();
  text(w, "upar tak", 11, C.dim, Font.semiboldSystemFont(11));
  return w;
}
function lockCircle() {
  const w = new ListWidget();
  const s = w.addStack();
  s.layoutVertically();
  const r1 = s.addStack();
  r1.addSpacer();
  text(r1, daysAfterTonight(), 16, Color.white());
  r1.addSpacer();
  const r2 = s.addStack();
  r2.addSpacer();
  text(r2, "din", 10, Color.white(), Font.semiboldSystemFont(10));
  r2.addSpacer();
  return w;
}
function inline() {
  const w = new ListWidget();
  text(w, `Narkanda: ${daysAfterTonight()} din`, 12, Color.white(), Font.semiboldSystemFont(12));
  return w;
}

function build(f) {
  const w = f === "large" || f === "extraLarge" ? large() : f === "small" ? small() : f === "accessoryRectangular" ? lockRect() : f === "accessoryCircular" ? lockCircle() : f === "accessoryInline" ? inline() : medium();
  // Redraw just after midnight so the day number drops by one; the clock ticks by itself till then.
  w.refreshAfterDate = new Date(nextMidnight().getTime() + 5000);
  return w;
}

if (config.runsInWidget) Script.setWidget(build(config.widgetFamily || "small"));
else {
  const a = new Alert();
  a.title = "Countdown widget";
  ["Preview small", "Preview medium", "Preview large"].forEach((x) => a.addAction(x));
  a.addCancelAction("Close");
  const i = await a.present();
  if (i === 0) await build("small").presentSmall();
  else if (i === 1) await build("medium").presentMedium();
  else if (i === 2) await build("large").presentLarge();
}
Script.complete();
