// NARKANDA countdown for Scriptable. Live day + hh:mm:ss timer, a 52-week burn grid, a stark line a day.
// Needs no password and no internet. Small, Medium, Large and Lock Screen sizes.
// Works in every Home Screen look (Default, Dark, Clear, Tinted): iOS drops the colours there,
// so every part also differs by brightness and shape, never by colour alone.
// 1. Scriptable → open your "Countdown" script (or + for a new one) → select all → paste this → Done.
// 2. Home Screen → long-press the widget → Edit Widget → Script: Countdown. Add more sizes the same way.

const TARGET = new Date("2027-12-17T00:00:00+05:30"); // Narkanda
const START = new Date("2026-12-17T00:00:00+05:30");
const DAY = 86400000;

// ---------- 10 looks: one a day, changes at midnight IST ----------
// Always near-black. The accent, the glow at the bottom and the line change.
const LOOKS = [
  { a: "#E5212E", glow: "#2A0306", tag: "TIME IS RUNNING", line: "Ye timer tera intezaar nahi karega." },
  { a: "#FF3B30", glow: "#2B0805", tag: "NO ZERO DAYS", line: "Har second ja raha hai. Wapas nahi aayega." },
  { a: "#D7263D", glow: "#25040A", tag: "NOT IN THE BLOOD", line: "Giving up is not in the blood, sir." },
  { a: "#FF5A1F", glow: "#2A0C03", tag: "GHADI CHAL RAHI HAI", line: "Ghadi chal rahi hai. Tu bhi chal." },
  { a: "#E5484D", glow: "#24070A", tag: "NO SHORTCUT", line: "Narkanda tak koi shortcut nahi." },
  { a: "#C8102E", glow: "#220308", tag: "AAJ YA KABHI NAHI", line: "Jo aaj nahi kiya, wo kabhi nahi hoga." },
  { a: "#FF453A", glow: "#2A0605", tag: "COMFORT KILLS", line: "Comfort tujhe yahin rok dega." },
  { a: "#E0301E", glow: "#270704", tag: "EK DIN KAM", line: "Ek din aur gaya. Tu aage badha?" },
  { a: "#F2EFE8", glow: "#1F0507", tag: "SILENT. STEADY. DAILY.", line: "Aaj ka pasina, kal ki chadhai." },
  { a: "#B91C1C", glow: "#200404", tag: "UPAR TAK", line: "Aaj skip kiya, toh kal bhi hoga." },
];
const LOOK = LOOKS[Math.floor((Date.now() + 19800000) / DAY) % LOOKS.length];

const C = {
  red: new Color(LOOK.a),
  redSoft: new Color(LOOK.a, 0.55),
  bone: new Color("#F2EFE8"),
  white: Color.white(),
  dim: new Color("#FFFFFF", 0.78),
  faint: new Color("#FFFFFF", 0.58),
  ghost: new Color("#FFFFFF", 0.3),
};
// Heavy condensed type for the big numbers; falls back to the system font if missing.
const COND = (s) => new Font("AvenirNextCondensed-Heavy", s);
const COND_B = (s) => new Font("AvenirNextCondensed-Bold", s);
const COND_D = (s) => new Font("AvenirNextCondensed-DemiBold", s);

function nextMidnight() {
  const m = new Date();
  m.setHours(24, 0, 0, 0);
  return m;
}
/** Whole days left after tonight's midnight; the clock ticks down to midnight. */
const daysLeft = () => Math.max(0, Math.round((TARGET - nextMidnight()) / DAY));
const daysGone = () => Math.max(0, Math.floor((Date.now() - START) / DAY));
const TOTAL_WEEKS = 52;
const weeksGone = () => Math.min(TOTAL_WEEKS, Math.floor((Date.now() - START) / (7 * DAY)));
const pct = () => Math.max(0, Math.min(100, Math.round(((Date.now() - START) / (TARGET - START)) * 100)));

function backdrop(w) {
  const g = new LinearGradient();
  g.colors = [new Color("#050505"), new Color("#080707"), new Color(LOOK.glow)];
  g.locations = [0, 0.6, 1];
  g.startPoint = new Point(0.5, 0);
  g.endPoint = new Point(0.5, 1);
  w.backgroundGradient = g;
}
function text(stack, s, font, color, scale) {
  const t = stack.addText(String(s));
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = scale || 0.6;
  return t;
}
function clock(stack, size, color) {
  const t = stack.addDate(nextMidnight());
  t.applyTimerStyle();
  t.font = Font.heavyMonospacedSystemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}
function dot(stack, size, color) {
  const d = stack.addStack();
  d.size = new Size(size, size);
  d.cornerRadius = size / 2;
  d.backgroundColor = color;
}
function header(w, size, right) {
  const top = w.addStack();
  top.centerAlignContent();
  dot(top, size * 0.6, C.red);
  top.addSpacer(6);
  text(top, "NARKANDA", COND(size + 2), C.bone);
  top.addSpacer();
  if (right) text(top, right, COND_B(size), C.dim);
  return top;
}

/** One row of 52 weeks: gone ones are ghosts, this week burns, the rest wait in dim red. */
function weekStrip(width, height) {
  const n = TOTAL_WEEKS, gap = width > 200 ? 2 : 1.2;
  const cw = (width - gap * (n - 1)) / n;
  const dc = new DrawContext();
  dc.size = new Size(width, height);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const gone = weeksGone();
  for (let i = 0; i < n; i++) {
    // Gone weeks are short and faint, this week is full and bright, the rest are full and half-bright.
    const hh = i < gone ? Math.max(1.5, height * 0.35) : height;
    const p = new Path();
    p.addRoundedRect(new Rect(i * (cw + gap), (height - hh) / 2, cw, hh), cw / 3, cw / 3);
    dc.addPath(p);
    dc.setFillColor(i < gone ? C.ghost : i === gone ? C.red : C.redSoft);
    dc.fillPath();
  }
  return dc.getImage();
}
/** 13 x 4 grid of weeks for the large widget. */
function weekGrid(width) {
  const cols = 13, rows = 4, gap = 5;
  const cw = (width - gap * (cols - 1)) / cols, ch = 10;
  const h = rows * ch + (rows - 1) * gap;
  const dc = new DrawContext();
  dc.size = new Size(width, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const gone = weeksGone();
  for (let i = 0; i < cols * rows; i++) {
    const x = (i % cols) * (cw + gap), y = Math.floor(i / cols) * (ch + gap);
    const hh = i < gone ? 3 : ch;
    const p = new Path();
    p.addRoundedRect(new Rect(x, y + (ch - hh) / 2, cw, hh), 1.5, 1.5);
    dc.addPath(p);
    dc.setFillColor(i < gone ? C.ghost : i === gone ? C.red : C.redSoft);
    dc.fillPath();
  }
  return { img: dc.getImage(), h };
}
/** Real widget width for this iPhone, so nothing gets squeezed or cut. */
function widgetWidth() {
  const w = typeof Device !== "undefined" ? Device.screenSize().width : 402;
  return w >= 440 ? 370 : w >= 428 ? 364 : w >= 414 ? 360 : w >= 402 ? 348 : w >= 390 ? 338 : 329;
}
const SMALL_W = () => Math.round(widgetWidth() * 0.47) - 28; // small is a bit under half a medium
function addImg(w, img, width, height) {
  const s = w.addStack();
  s.addImage(img).imageSize = new Size(width, height);
}

function small() {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(13, 14, 12, 14);
  header(w, 11, `${pct()}%`);
  w.addSpacer();
  const big = w.addStack();
  big.bottomAlignContent();
  text(big, daysLeft(), COND(58), C.white, 0.7);
  big.addSpacer(4);
  const lab = big.addStack();
  lab.layoutVertically();
  text(lab, "DIN", COND(14), C.red);
  text(lab, "BAAKI", COND_B(11), C.dim);
  lab.addSpacer(6);
  big.addSpacer();
  const r = w.addStack();
  clock(r, 19, C.red);
  r.addSpacer();
  w.addSpacer(7);
  const sw = SMALL_W();
  addImg(w, weekStrip(sw, 7), sw, 7);
  w.addSpacer(5);
  text(w, `${daysGone()} din gaye. Wapas nahi aayenge.`, COND_D(11), C.faint, 0.75);
  return w;
}

function medium() {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(14, 18, 13, 18);
  header(w, 12, LOOK.tag);
  w.addSpacer();
  const row = w.addStack();
  row.bottomAlignContent();
  text(row, daysLeft(), COND(70), C.white, 0.7);
  row.addSpacer(6);
  const lab = row.addStack();
  lab.layoutVertically();
  text(lab, "DIN", COND(17), C.red);
  text(lab, "BAAKI", COND_B(13), C.dim);
  lab.addSpacer(9);
  row.addSpacer();
  const right = row.addStack();
  right.layoutVertically();
  text(right, "AAJ KHATAM HONE MEIN", COND_B(10), C.faint);
  right.addSpacer(1);
  clock(right, 27, C.red);
  right.addSpacer(9);
  w.addSpacer(6);
  const mw = widgetWidth() - 36;
  addImg(w, weekStrip(mw, 8), mw, 8);
  w.addSpacer(6);
  const foot = w.addStack();
  foot.centerAlignContent();
  text(foot, LOOK.line, COND_B(14), C.bone, 0.7);
  foot.addSpacer();
  text(foot, `${daysGone()} GAYE`, COND_B(11), C.faint);
  return w;
}

function stat(row, label, value, color) {
  const s = row.addStack();
  s.layoutVertically();
  text(s, label, COND_B(11), C.faint);
  text(s, value, COND(22), color);
}
function large() {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(18, 20, 18, 20);
  header(w, 13, "17·12·2027");
  w.addSpacer(2);
  text(w, LOOK.tag, COND_B(13), C.red);
  w.addSpacer();
  const row = w.addStack();
  row.bottomAlignContent();
  text(row, daysLeft(), COND(112), C.white, 0.7);
  row.addSpacer(8);
  const lab = row.addStack();
  lab.layoutVertically();
  text(lab, "DIN", COND(26), C.red);
  text(lab, "BAAKI", COND_B(18), C.dim);
  lab.addSpacer(16);
  row.addSpacer();
  const c = w.addStack();
  c.centerAlignContent();
  clock(c, 40, C.red);
  c.addSpacer(8);
  text(c, "aaj ke bache", COND_D(14), C.dim);
  c.addSpacer();
  w.addSpacer();
  const lw = widgetWidth() - 40;
  const g = weekGrid(lw);
  addImg(w, g.img, lw, g.h);
  w.addSpacer(10);
  const stats = w.addStack();
  stat(stats, "GAYE", `${daysGone()} din`, C.dim);
  stats.addSpacer();
  stat(stats, "HAFTE BACHE", `${TOTAL_WEEKS - weeksGone()}`, C.bone);
  stats.addSpacer();
  stat(stats, "RASTA", `${pct()}%`, C.red);
  w.addSpacer(10);
  text(w, LOOK.line, COND(17), C.bone, 0.7);
  return w;
}

// ---------- Lock Screen (iOS tints these, so everything is white) ----------
function lockRect() {
  const w = new ListWidget();
  const a = w.addStack();
  a.bottomAlignContent();
  text(a, daysLeft(), COND(26), C.white, 0.8);
  a.addSpacer(4);
  text(a, "DIN · NARKANDA", COND_B(12), C.dim);
  a.addSpacer();
  const b = w.addStack();
  clock(b, 17, C.white);
  b.addSpacer();
  w.addSpacer(3);
  const s = w.addStack();
  const strip = weekStripMono(150, 4);
  s.addImage(strip).imageSize = new Size(150, 4);
  return w;
}
function weekStripMono(width, height) {
  const n = TOTAL_WEEKS, gap = 1;
  const cw = (width - gap * (n - 1)) / n;
  const dc = new DrawContext();
  dc.size = new Size(width, height);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const gone = weeksGone();
  for (let i = 0; i < n; i++) {
    const hh = i < gone ? Math.max(1, height * 0.4) : height;
    dc.setFillColor(new Color("#FFFFFF", i < gone ? 0.35 : 0.95));
    dc.fillRect(new Rect(i * (cw + gap), (height - hh) / 2, cw, hh));
  }
  return dc.getImage();
}
/** Ring that empties as the year burns, with the day count in the middle. */
function lockCircle() {
  const w = new ListWidget();
  const S = 76, R = 33, lw = 5, cx = S / 2, cy = S / 2;
  const dc = new DrawContext();
  dc.size = new Size(S, S);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const arc = (from, to, color) => {
    const p = new Path(), pts = [];
    const steps = Math.max(2, Math.ceil((to - from) * 120));
    for (let i = 0; i <= steps; i++) {
      const t = (from + ((to - from) * i) / steps) * 2 * Math.PI - Math.PI / 2;
      pts.push(new Point(cx + R * Math.cos(t), cy + R * Math.sin(t)));
    }
    p.addLines(pts);
    dc.addPath(p);
    dc.setStrokeColor(color);
    dc.setLineWidth(lw);
    dc.strokePath();
  };
  const left = 1 - pct() / 100;
  arc(0, 1, new Color("#FFFFFF", 0.32));
  if (left > 0) arc(1 - left, 1, Color.white());
  dc.setTextAlignedCenter();
  dc.setTextColor(Color.white());
  dc.setFont(COND(24));
  dc.drawTextInRect(String(daysLeft()), new Rect(0, 17, S, 30));
  dc.setFont(COND_B(10));
  dc.drawTextInRect("DIN", new Rect(0, 45, S, 14));
  w.addImage(dc.getImage());
  return w;
}
function inline() {
  const w = new ListWidget();
  text(w, `⏳ Narkanda ${daysLeft()} din · ruk mat`, Font.semiboldSystemFont(12), C.white);
  return w;
}

function build(f) {
  const w = f === "large" || f === "extraLarge" ? large()
    : f === "small" ? small()
    : f === "accessoryRectangular" ? lockRect()
    : f === "accessoryCircular" ? lockCircle()
    : f === "accessoryInline" ? inline()
    : medium();
  // Redraw just after midnight: the day drops by one and a new look and line come in.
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
