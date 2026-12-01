// Gym widget for Scriptable (free on the App Store). v2: more info + one-tap actions.
// 1. Open Scriptable, tap +, paste the script from the Gym app (Progress → Widgets), name it "Gym".
// 2. Tap ▶ once and enter your app password (stored in your iPhone Keychain).
// 3. Long-press the Home Screen → Edit → Add Widget → Scriptable → pick a size → long-press it →
//    Edit Widget → Script: Gym. Small widgets: set Parameter to gym, food or focus to choose what it shows.
// Medium and large widgets have buttons: tap +0.5 L, +Whey, Check in… Scriptable opens for a
// second, logs it, and closes again.

const APP = "https://gym-app-bay-zeta.vercel.app";
const KEY = "gym-app-key";
const CACHE = "gym-widget-cache.json";

const C = {
  bg: new Color("#141A17"),
  bg2: new Color("#1E2622"),
  card: new Color("#FFFFFF", 0.07),
  forest: new Color("#0F6A4E"),
  lime: new Color("#D4F26A"),
  mint: new Color("#6EC9C2"),
  peach: new Color("#F5B79B"),
  red: new Color("#FF7A7F"),
  white: Color.white(),
  ink: new Color("#121614"),
  dim: new Color("#FFFFFF", 0.62),
  faint: new Color("#FFFFFF", 0.35),
  track: new Color("#FFFFFF", 0.14),
};

// ---------- data ----------

async function getKey() {
  if (Keychain.contains(KEY)) return Keychain.get(KEY);
  if (config.runsInWidget) return null;
  const a = new Alert();
  a.title = "Gym app password";
  a.message = "Enter it once. It's saved in your iPhone Keychain, not in this script.";
  a.addSecureTextField("Password");
  a.addAction("Save");
  a.addCancelAction("Cancel");
  if ((await a.present()) === -1) return null;
  const k = a.textFieldValue(0).trim();
  if (k) Keychain.set(KEY, k);
  return k || null;
}

function cachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.cacheDirectory(), CACHE);
}

async function loadData(key) {
  const fm = FileManager.local();
  try {
    const r = new Request(`${APP}/api/summary`);
    r.headers = { "x-app-key": key };
    r.timeoutInterval = 12;
    const d = await r.loadJSON();
    if (r.response.statusCode === 401) return { error: "Wrong password. Open Scriptable → Gym → Change password." };
    if (!d || typeof d.protein !== "number") throw new Error("bad response");
    fm.writeString(cachePath(), JSON.stringify(d));
    return d;
  } catch (e) {
    if (fm.fileExists(cachePath())) return { ...JSON.parse(fm.readString(cachePath())), stale: true };
    return { error: "Can't reach the app. Check your connection." };
  }
}

async function act(key, action) {
  const r = new Request(`${APP}/api/widget/act`);
  r.method = "POST";
  r.headers = { "x-app-key": key, "content-type": "application/json" };
  r.body = JSON.stringify({ action });
  r.timeoutInterval = 12;
  const j = await r.loadJSON();
  if (r.response.statusCode === 401) throw new Error("Wrong password. Run Gym → Change password.");
  if (!j.ok) throw new Error(j.error || "Couldn't save.");
  return j.message;
}

// A tap on a widget button opens this script with ?action=…
const runUrl = (action) => `scriptable:///run/${encodeURIComponent(Script.name())}?action=${action}`;

// ---------- drawing helpers ----------

function ring(value, size, color, track, width) {
  const dc = new DrawContext();
  dc.size = new Size(size, size);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const r = size / 2 - width / 2;
  const cx = size / 2;
  const arc = (from, to, col) => {
    const p = new Path();
    const steps = Math.max(2, Math.ceil((to - from) * 90));
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI / 2 + (from + ((to - from) * i) / steps) * Math.PI * 2;
      const pt = new Point(cx + r * Math.cos(a), cx + r * Math.sin(a));
      if (i === 0) p.move(pt);
      else p.addLine(pt);
    }
    dc.addPath(p);
    dc.setStrokeColor(col);
    dc.setLineWidth(width);
    dc.strokePath();
  };
  arc(0, 1, track);
  const v = Math.max(0, Math.min(1, value));
  if (v > 0.005) arc(0, v, color);
  return dc.getImage();
}

function bar(value, w, h, color, track) {
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const bg = new Path();
  bg.addRoundedRect(new Rect(0, 0, w, h), h / 2, h / 2);
  dc.addPath(bg);
  dc.setFillColor(track);
  dc.fillPath();
  const v = Math.max(0, Math.min(1, value));
  if (v > 0) {
    const fg = new Path();
    fg.addRoundedRect(new Rect(0, 0, Math.max(h, w * v), h), h / 2, h / 2);
    dc.addPath(fg);
    dc.setFillColor(color);
    dc.fillPath();
  }
  return dc.getImage();
}

/** This week Mon..Sun as dots: filled = went to the gym, ring = today. */
function weekDots(week, dot, gap) {
  const n = 7;
  const dc = new DrawContext();
  dc.size = new Size(n * dot + (n - 1) * gap, dot);
  dc.opaque = false;
  dc.respectScreenScale = true;
  week.forEach((d, i) => {
    const x = i * (dot + gap);
    const p = new Path();
    p.addRoundedRect(new Rect(x, 0, dot, dot), dot / 2, dot / 2);
    dc.addPath(p);
    if (d.gym) {
      dc.setFillColor(C.lime);
      dc.fillPath();
    } else {
      dc.setFillColor(d.future ? new Color("#FFFFFF", 0.06) : C.track);
      dc.fillPath();
    }
    if (d.today) {
      const o = new Path();
      o.addRoundedRect(new Rect(x + 1, 1, dot - 2, dot - 2), dot / 2 - 1, dot / 2 - 1);
      dc.addPath(o);
      dc.setStrokeColor(d.gym ? C.ink : C.white);
      dc.setLineWidth(2);
      dc.strokePath();
    }
  });
  return dc.getImage();
}

// Scriptable centres anything added straight to the widget: put such items in their own row.
const isWidget = (p) => typeof p.layoutVertically !== "function";

function text(stack, s, size, color, weight = "regular") {
  const host = isWidget(stack) ? stack.addStack() : stack;
  const t = host.addText(String(s));
  t.font = weight === "bold" ? Font.boldRoundedSystemFont(size) : weight === "semibold" ? Font.semiboldRoundedSystemFont(size) : Font.mediumRoundedSystemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  if (host !== stack) host.addSpacer();
  return t;
}

function image(stack, img, w, h) {
  const host = isWidget(stack) ? stack.addStack() : stack;
  host.addImage(img).imageSize = new Size(w, h);
  if (host !== stack) host.addSpacer();
}

function row(parent) {
  const r = parent.addStack();
  r.centerAlignContent();
  return r;
}

/** A rounded pill; with an action it becomes a button (medium/large widgets). */
function pill(parent, label, { action, bg = C.card, color = C.white, size = 11 } = {}) {
  const p = parent.addStack();
  p.backgroundColor = bg;
  p.cornerRadius = 11;
  p.setPadding(5, 7, 5, 7);
  p.centerAlignContent();
  text(p, label, size, color, "semibold");
  if (action) p.url = runUrl(action);
  return p;
}

const fmtK = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));

function gymStatus(d) {
  if (d.atGym) return { big: "At Cult", sub: d.atGymMinutesLeft ? `logs in ${d.atGymMinutesLeft} min` : "logging…", color: C.lime };
  if (d.gymToday) return { big: "Gym ✓", sub: `${d.gymDaysThisWeek}/${d.gymPerWeek} this week`, color: C.lime };
  if (d.gymDayToday) return { big: "Go today", sub: `Day ${d.nextDay} · ${d.nextDayTitle}`, color: C.white };
  return { big: "Rest day", sub: d.nextGym ? `Next: ${d.nextGym.title.replace("Gym · ", "")} ${dayName(d.nextGym.date)}` : "Recover well", color: C.white };
}
const dayName = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" });
const gapLine = (d) => (d.daysSinceGym === null ? "No gym days yet" : d.gymToday ? "Logged today" : d.daysSinceGym === 1 ? "Last gym: yesterday" : `Last gym: ${d.daysSinceGym} days ago`);
const EAT = { clean: ["Clean ✓", C.lime], off: ["Off plan", C.peach], cheat: ["Cheat meal", C.peach] };

function metricRow(parent, label, value, target, unit, color, w) {
  const r = parent.addStack();
  r.layoutVertically();
  const head = r.addStack();
  text(head, label, 11, C.dim, "semibold");
  head.addSpacer();
  text(head, `${value}/${target}${unit}`, 11, C.white, "semibold");
  r.addSpacer(3);
  image(r, bar(target ? value / target : 0, w, 6, color, C.track), w, 6);
}

// ---------- layouts ----------

function errorWidget(msg) {
  const w = new ListWidget();
  w.url = APP;
  w.backgroundColor = C.bg;
  text(w, "Gym", 15, C.lime, "bold");
  w.addSpacer(6);
  const t = text(w, msg, 12, C.white);
  t.lineLimit = 4;
  return w;
}

function smallGym(d) {
  const w = new ListWidget();
  const g = gymStatus(d);
  w.backgroundColor = d.gymToday ? C.forest : C.bg;
  w.setPadding(14, 14, 12, 14);
  const top = row(w);
  text(top, "GYM", 11, C.lime, "bold");
  top.addSpacer();
  text(top, `${d.gymDaysThisWeek}/${d.gymPerWeek} wk`, 11, C.dim, "semibold");
  w.addSpacer(8);
  image(w, weekDots(d.week || [], 14, 5), 128, 14);
  w.addSpacer();
  text(w, g.big, 24, g.color, "bold");
  text(w, g.sub, 11, C.dim, "semibold");
  w.addSpacer(8);
  image(w, bar(d.protein / d.proteinTarget, 142, 6, C.lime, C.track), 142, 6);
  w.addSpacer(3);
  text(w, `${d.protein}/${d.proteinTarget} g protein`, 10, C.dim, "semibold");
  return w;
}

function smallFood(d) {
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.setPadding(14, 14, 12, 14);
  const top = row(w);
  text(top, "PROTEIN", 11, C.lime, "bold");
  top.addSpacer();
  text(top, `${fmtK(d.kcal)} kcal`, 11, C.dim, "semibold");
  w.addSpacer(6);
  const big = row(w);
  text(big, d.protein, 32, C.white, "bold");
  big.addSpacer(3);
  text(big, `/${d.proteinTarget} g`, 13, C.dim, "semibold");
  big.addSpacer();
  image(w, bar(d.protein / d.proteinTarget, 142, 6, C.lime, C.track), 142, 6);
  w.addSpacer(8);
  const items = d.food || [];
  if (!items.length) text(w, "Nothing logged yet", 11, C.faint, "semibold");
  items.slice(0, 3).forEach((f) => {
    const r = row(w);
    text(r, f.name, 11, C.dim, "semibold");
    r.addSpacer();
    text(r, `${f.protein} g`, 11, C.white, "semibold");
  });
  w.addSpacer();
  return w;
}

function smallFocus(d) {
  const w = new ListWidget();
  const f = d.focus || { days: 0, best: 0, urges: 0, next: 1, progress: 0 };
  w.backgroundColor = C.bg;
  w.setPadding(14, 14, 12, 14);
  text(w, "🔒 MIND CONTROL", 10, C.lime, "bold");
  w.addSpacer();
  const big = row(w);
  text(big, f.days, 40, C.white, "bold");
  big.addSpacer(4);
  text(big, f.days === 1 ? "day" : "days", 14, C.dim, "semibold");
  big.addSpacer();
  w.addSpacer(6);
  image(w, bar(f.progress, 142, 6, C.lime, C.track), 142, 6);
  w.addSpacer(4);
  text(w, `${f.next - f.days} to ${f.next} · best ${f.best}`, 10, C.dim, "semibold");
  text(w, `${f.urges} ${f.urges === 1 ? "urge" : "urges"} beaten`, 10, C.dim, "semibold");
  return w;
}

function medium(d) {
  const w = new ListWidget();
  const g = gymStatus(d);
  w.backgroundColor = C.bg;
  w.setPadding(14, 16, 12, 16);
  const cols = w.addStack();
  // left: gym today + week
  const left = cols.addStack();
  left.layoutVertically();
  text(left, "GYM", 11, C.lime, "bold");
  left.addSpacer(2);
  text(left, g.big, 22, g.color, "bold");
  text(left, g.sub, 10, C.dim, "semibold");
  left.addSpacer(6);
  image(left, weekDots(d.week || [], 12, 4), 108, 12);
  left.addSpacer(4);
  if (d.focus) text(left, `🔒 ${d.focus.days}d · best ${d.focus.best}`, 10, C.dim, "semibold");
  cols.addSpacer();
  // right: today's numbers
  const right = cols.addStack();
  right.layoutVertically();
  right.size = new Size(150, 0);
  metricRow(right, "Protein", d.protein, d.proteinTarget, "g", C.lime, 150);
  right.addSpacer(7);
  metricRow(right, "Water", d.water, d.waterTarget, "L", C.mint, 150);
  right.addSpacer(7);
  metricRow(right, "Steps", fmtK(d.steps), fmtK(d.stepsTarget), "", C.peach, 150);
  w.addSpacer();
  // buttons
  const acts = row(w);
  pill(acts, "💧 +0.5 L", { action: "water" });
  acts.addSpacer(5);
  pill(acts, "🥤 Whey", { action: "whey" });
  acts.addSpacer(5);
  pill(acts, "🥚 Eggs", { action: "eggs" });
  acts.addSpacer(5);
  if (d.gymToday) pill(acts, "✓ Gym", { bg: C.lime, color: C.ink });
  else pill(acts, "Check in", { action: "checkin", bg: C.lime, color: C.ink });
  acts.addSpacer();
  return w;
}

function large(d) {
  const w = new ListWidget();
  const g = gymStatus(d);
  w.backgroundColor = C.bg;
  w.setPadding(16, 16, 14, 16);

  // header
  const head = row(w);
  const date = new Date(`${d.today}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
  text(head, date.toUpperCase(), 11, C.dim, "bold");
  head.addSpacer();
  const e = EAT[d.eating];
  if (e) pill(head, e[0], { bg: e[1], color: C.ink, size: 10 });
  else pill(head, "Mark clean", { action: "clean", size: 10 });
  w.addSpacer(8);

  // gym row
  const gr = row(w);
  const gl = gr.addStack();
  gl.layoutVertically();
  text(gl, g.big, 24, g.color, "bold");
  text(gl, g.sub, 11, C.dim, "semibold");
  gr.addSpacer();
  const gw = gr.addStack();
  gw.layoutVertically();
  image(gw, weekDots(d.week || [], 15, 5), 135, 15);
  gw.addSpacer(3);
  const lbl = gw.addStack();
  (d.week || []).forEach((x, i) => {
    const s = lbl.addStack();
    s.size = new Size(i === 6 ? 15 : 20, 0);
    text(s, x.d, 9, x.today ? C.white : C.faint, "semibold");
  });
  w.addSpacer(10);

  // numbers
  const nums = row(w);
  const L = nums.addStack();
  L.layoutVertically();
  metricRow(L, "Protein", d.protein, d.proteinTarget, " g", C.lime, 150);
  L.addSpacer(7);
  metricRow(L, "Water", d.water, d.waterTarget, " L", C.mint, 150);
  nums.addSpacer();
  const R = nums.addStack();
  R.layoutVertically();
  metricRow(R, "Steps", fmtK(d.steps), fmtK(d.stepsTarget), "", C.peach, 150);
  R.addSpacer(7);
  metricRow(R, "Calories", fmtK(d.kcal), fmtK(d.kcalTarget), "", C.white, 150);
  w.addSpacer(10);

  // food + mind control side by side
  const mid = row(w);
  const food = mid.addStack();
  food.layoutVertically();
  food.backgroundColor = C.card;
  food.cornerRadius = 14;
  food.setPadding(8, 10, 8, 10);
  food.size = new Size(158, 78);
  text(food, "ATE TODAY", 9, C.lime, "bold");
  food.addSpacer(3);
  const items = d.food || [];
  if (!items.length) text(food, "Nothing logged yet", 11, C.faint, "semibold");
  items.slice(0, 3).forEach((f) => {
    const r = food.addStack();
    text(r, f.name, 11, C.dim, "semibold");
    r.addSpacer();
    text(r, `${f.protein}g`, 11, C.white, "semibold");
  });
  food.addSpacer();
  mid.addSpacer();
  const fc = mid.addStack();
  fc.layoutVertically();
  fc.backgroundColor = C.card;
  fc.cornerRadius = 14;
  fc.setPadding(8, 10, 8, 10);
  fc.size = new Size(158, 78);
  const f = d.focus || { days: 0, best: 0, urges: 0, next: 1, progress: 0 };
  const fh = fc.addStack();
  text(fh, "🔒 MIND CONTROL", 9, C.lime, "bold");
  fh.addSpacer();
  const fb = fc.addStack();
  fb.bottomAlignContent();
  text(fb, f.days, 24, C.white, "bold");
  fb.addSpacer(3);
  text(fb, f.days === 1 ? "day" : "days", 11, C.dim, "semibold");
  fb.addSpacer();
  text(fb, `best ${f.best}`, 10, C.dim, "semibold");
  fc.addSpacer(4);
  image(fc, bar(f.progress, 140, 5, C.lime, C.track), 140, 5);
  fc.addSpacer(3);
  text(fc, `${f.urges} ${f.urges === 1 ? "urge" : "urges"} beaten · ${f.next - f.days} to ${f.next}`, 9, C.dim, "semibold");
  fc.url = runUrl("urge");
  w.addSpacer(10);

  // do now
  if (d.todo) {
    const t = row(w);
    text(t, d.todo.now ? "DO NOW" : `NEXT ${d.todo.time}`, 10, C.lime, "bold");
    t.addSpacer(6);
    text(t, d.todo.title, 12, C.white, "semibold");
    t.addSpacer();
    text(t, `${d.todoDone}/${d.todoTotal}`, 10, C.dim, "semibold");
    w.addSpacer(8);
  }

  // buttons
  const acts = row(w);
  pill(acts, "💧+0.5L", { action: "water", size: 10 });
  acts.addSpacer(4);
  pill(acts, "🥤Whey", { action: "whey", size: 10 });
  acts.addSpacer(4);
  pill(acts, "🥚Eggs", { action: "eggs", size: 10 });
  acts.addSpacer(4);
  pill(acts, "🧀Paneer", { action: "paneer", size: 10 });
  acts.addSpacer();
  if (d.gymToday) pill(acts, "✓ Gym", { bg: C.lime, color: C.ink, size: 10 });
  else pill(acts, "Check in", { action: "checkin", bg: C.lime, color: C.ink, size: 10 });
  w.addSpacer(8);

  // weight
  const wr = row(w);
  text(wr, `${d.weight} → ${d.goalWeight} kg`, 12, C.white, "bold");
  wr.addSpacer();
  text(wr, `${d.toGo} kg to go · ${d.goalPct}%`, 10, C.dim, "semibold");
  w.addSpacer(4);
  image(w, bar(d.goalPct / 100, 330, 5, C.lime, C.track), 330, 5);
  return w;
}

function lockRect(d) {
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  const g = gymStatus(d);
  const a = row(w);
  text(a, g.big, 15, C.white, "bold");
  a.addSpacer(5);
  text(a, `· ${d.gymDaysThisWeek}/${d.gymPerWeek} wk`, 12, C.dim, "semibold");
  a.addSpacer();
  text(w, `${d.protein}/${d.proteinTarget} g · ${d.water}/${d.waterTarget} L`, 12, C.white, "semibold");
  text(w, d.focus ? `🔒 ${d.focus.days}d · ${d.toGo} kg to go` : `${d.toGo} kg to go`, 11, C.dim, "semibold");
  return w;
}

function lockCircle(d) {
  const w = new ListWidget();
  const s = w.addStack();
  s.size = new Size(60, 60);
  s.backgroundImage = ring(d.protein / d.proteinTarget, 60, C.white, new Color("#FFFFFF", 0.25), 6);
  s.centerAlignContent();
  s.layoutVertically();
  s.addSpacer();
  const r1 = s.addStack();
  r1.addSpacer();
  text(r1, d.protein, 16, C.white, "bold");
  r1.addSpacer();
  const r2 = s.addStack();
  r2.addSpacer();
  text(r2, "g", 9, C.white, "semibold");
  r2.addSpacer();
  s.addSpacer();
  return w;
}

function lockInline(d) {
  const w = new ListWidget();
  const g = d.gymToday ? "Gym ✓" : d.daysSinceGym === null ? "No gym yet" : `${d.daysSinceGym}d since gym`;
  text(w, `${g} · ${d.protein}/${d.proteinTarget}g${d.focus ? ` · 🔒${d.focus.days}d` : ""}`, 12, C.white);
  return w;
}

// ---------- run ----------

async function build(family, param) {
  const key = await getKey();
  if (!key) return errorWidget("Open Scriptable and tap ▶ on Gym to enter your password.");
  const raw = await loadData(key);
  if (raw.error) return errorWidget(raw.error);
  // Defaults keep the widget readable if the app adds or renames a field.
  const d = { protein: 0, proteinTarget: 160, kcal: 0, kcalTarget: 2200, water: 0, waterTarget: 4, steps: 0, stepsTarget: 8000, gymPerWeek: 3, gymDaysThisWeek: 0, gymDaysThisMonth: 0, goalPct: 0, week: [], food: [], ...raw };
  const p = String(param || "").toLowerCase().trim();
  const w =
    family === "small" ? (p === "food" ? smallFood(d) : p === "focus" ? smallFocus(d) : smallGym(d))
    : family === "large" ? large(d)
    : family === "accessoryRectangular" ? lockRect(d)
    : family === "accessoryCircular" ? lockCircle(d)
    : family === "accessoryInline" ? lockInline(d)
    : medium(d);
  w.url = w.url || APP;
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  if (d.stale && !family.startsWith("accessory")) {
    w.addSpacer(2);
    text(w, "offline · last data", 9, C.dim);
  }
  return w;
}

const action = typeof args !== "undefined" && args.queryParameters ? args.queryParameters.action : null;

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || "medium", typeof args !== "undefined" ? args.widgetParameter : null));
} else if (action) {
  // Tapped a widget button: log it, confirm, and get out of the way.
  let msg;
  try {
    const key = await getKey();
    if (!key) throw new Error("Enter your password first: open Gym in Scriptable and tap ▶.");
    msg = await act(key, action);
  } catch (e) {
    msg = `Didn't save: ${e.message}`;
  }
  const n = new Notification();
  n.title = "Gym";
  n.body = msg;
  await n.schedule();
  App.close();
} else {
  const menu = new Alert();
  menu.title = "Gym widget";
  menu.addAction("Preview small");
  menu.addAction("Preview medium");
  menu.addAction("Preview large");
  menu.addAction("Change password");
  menu.addCancelAction("Close");
  const i = await menu.present();
  if (i === 3) {
    if (Keychain.contains(KEY)) Keychain.remove(KEY);
    await getKey();
  } else if (i >= 0) {
    const fam = ["small", "medium", "large"][i];
    const w = await build(fam, null);
    if (fam === "small") await w.presentSmall();
    else if (fam === "large") await w.presentLarge();
    else await w.presentMedium();
  }
}
Script.complete();
