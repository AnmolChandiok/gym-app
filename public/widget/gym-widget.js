// Gym widget for Scriptable (free on the App Store).
// 1. Open Scriptable, tap +, paste this whole script, name it "Gym".
// 2. Tap ▶ once and enter your app password (stored in your iPhone Keychain).
// 3. Long-press the Home Screen → + → Scriptable → pick a size → Edit Widget → Script: Gym.
//    Lock Screen: customise the Lock Screen → add Scriptable → Script: Gym.

const APP = "https://gym-app-bay-zeta.vercel.app";
const KEY = "gym-app-key";
const CACHE = "gym-widget-cache.json";

const C = {
  ink: new Color("#1A201D"),
  forest: new Color("#0F6A4E"),
  lime: new Color("#D4F26A"),
  mint: new Color("#6EC9C2"),
  peach: new Color("#F5B79B"),
  white: Color.white(),
  dim: new Color("#FFFFFF", 0.6),
  track: new Color("#FFFFFF", 0.16),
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
    if (r.response.statusCode === 401) return { error: "Wrong password — open Scriptable and run Gym again." };
    if (!d || typeof d.protein !== "number") throw new Error("bad response");
    fm.writeString(cachePath(), JSON.stringify(d));
    return d;
  } catch (e) {
    if (fm.fileExists(cachePath())) return { ...JSON.parse(fm.readString(cachePath())), stale: true };
    return { error: "Can't reach the app. Check your connection." };
  }
}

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

// Scriptable centres anything added straight to the widget. Put such items in their own row with
// a trailing spacer so every line starts at the left edge, like a native widget.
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

function gymLine(d) {
  if (d.atGym) return d.atGymMinutesLeft ? `At Cult · logs in ${d.atGymMinutesLeft} min` : "At Cult · logging…";
  if (d.gymToday) return "Gym day logged ✓";
  if (d.daysSinceGym === null) return "No gym days yet";
  return d.daysSinceGym === 1 ? "Last gym: yesterday" : `Last gym: ${d.daysSinceGym} days ago`;
}

function nextLine(d) {
  if (d.gymDayToday && !d.gymToday) return `Today: Day ${d.nextDay} · ${d.nextDayTitle}`;
  if (d.nextGym) {
    const day = new Date(`${d.nextGym.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" });
    return `Next: ${d.nextGym.title.replace("Gym · ", "")} · ${day}`;
  }
  return `Next: Day ${d.nextDay}`;
}

// ---------- layouts ----------

function errorWidget(msg) {
  const w = new ListWidget();
  w.url = APP;
  w.backgroundColor = C.ink;
  text(w, "Gym", 15, C.lime, "bold");
  w.addSpacer(6);
  const t = text(w, msg, 12, C.white);
  t.lineLimit = 4;
  return w;
}

function small(d) {
  const w = new ListWidget();
  w.backgroundColor = C.forest;
  w.setPadding(14, 14, 14, 14);
  const top = w.addStack();
  text(top, "GYM", 11, C.lime, "bold");
  top.addSpacer();
  text(top, `${d.gymDaysThisWeek}/${d.gymPerWeek} wk`, 11, C.dim, "semibold");
  w.addSpacer();
  const big = d.gymToday ? "✓" : d.daysSinceGym === null ? "–" : `${d.daysSinceGym}d`;
  text(w, big, 38, d.daysSinceGym !== null && d.daysSinceGym >= 4 && !d.gymToday ? C.peach : C.white, "bold");
  text(w, gymLine(d), 11, C.dim, "semibold");
  w.addSpacer(6);
  text(w, nextLine(d), 12, C.white, "semibold");
  w.addSpacer(8);
  image(w, bar(d.protein / d.proteinTarget, 130, 6, C.lime, C.track), 130, 6);
  w.addSpacer(3);
  text(w, `${d.protein}/${d.proteinTarget} g protein`, 10, C.dim);
  return w;
}

function metricRow(parent, label, value, target, unit, color) {
  const row = parent.addStack();
  row.layoutVertically();
  const head = row.addStack();
  text(head, label, 11, C.dim, "semibold");
  head.addSpacer();
  text(head, `${value}/${target}${unit}`, 11, C.white, "semibold");
  row.addSpacer(3);
  row.addImage(bar(value / target, 150, 6, color, C.track)).imageSize = new Size(150, 6);
}

function medium(d) {
  const w = new ListWidget();
  w.backgroundColor = C.ink;
  w.setPadding(14, 16, 14, 16);
  const cols = w.addStack();
  const left = cols.addStack();
  left.layoutVertically();
  text(left, "GYM", 11, C.lime, "bold");
  left.addSpacer(4);
  text(left, d.gymToday ? "Done ✓" : d.daysSinceGym === null ? "–" : `${d.daysSinceGym}d`, 32, d.daysSinceGym >= 4 && !d.gymToday ? C.peach : C.white, "bold");
  text(left, gymLine(d), 10, C.dim, "semibold");
  left.addSpacer();
  text(left, nextLine(d), 11, C.white, "semibold");
  text(left, `${d.gymDaysThisMonth} this month · ${d.toGo} kg to go`, 10, C.dim);
  cols.addSpacer(); // push the bars to the right edge so both columns line up with the widget edges
  const right = cols.addStack();
  right.layoutVertically();
  right.size = new Size(150, 0);
  metricRow(right, "Protein", d.protein, d.proteinTarget, "g", C.lime);
  right.addSpacer(9);
  metricRow(right, "Water", d.water, d.waterTarget, "L", C.mint);
  right.addSpacer(9);
  metricRow(right, "Steps", Math.round(d.steps / 100) / 10, d.stepsTarget / 1000, "k", C.peach);
  return w;
}

function large(d) {
  const w = medium(d);
  w.addSpacer();
  // Three quick stats across the middle.
  const stats = w.addStack();
  const stat = (label, value, sub) => {
    const c = stats.addStack();
    c.layoutVertically();
    text(c, label, 10, C.dim, "semibold");
    text(c, value, 20, C.white, "bold");
    text(c, sub, 10, C.dim);
  };
  stat("TODAY'S PLAN", `${d.todoDone ?? 0}/${d.todoTotal ?? 0}`, "done");
  stats.addSpacer();
  stat("CALORIES", `${(d.kcal ?? 0).toLocaleString("en-IN")}`, `of ${(d.kcalTarget ?? 0).toLocaleString("en-IN")}`);
  stats.addSpacer();
  stat("STREAK", `${d.streakWeeks ?? 0} wk`, `${d.gymDaysThisWeek}/${d.gymPerWeek} this week`);
  w.addSpacer();
  const box = w.addStack();
  box.layoutVertically();
  box.backgroundColor = new Color("#FFFFFF", 0.07);
  box.cornerRadius = 14;
  box.setPadding(10, 12, 10, 12);
  const head = box.addStack();
  text(head, d.todo ? (d.todo.now ? "DO NOW" : `NEXT · ${d.todo.time}`) : "TODAY", 10, C.lime, "bold");
  head.addSpacer();
  box.addSpacer(2);
  text(box, d.todo ? d.todo.title : "Everything's done", 14, C.white, "semibold");
  if (d.todo) {
    const t = text(box, d.todo.detail, 11, C.dim);
    t.lineLimit = 2;
  }
  w.addSpacer(10);
  const g = w.addStack();
  text(g, `${d.weight} → ${d.goalWeight} kg`, 13, C.white, "bold");
  g.addSpacer();
  text(g, d.pacePerWeek == null ? `${d.goalPct}% there` : `${d.pacePerWeek > 0 ? "+" : ""}${d.pacePerWeek} kg/wk`, 12, C.dim, "semibold");
  w.addSpacer(4);
  image(w, bar(d.goalPct / 100, 330, 6, C.lime, C.track), 330, 6);
  return w;
}

function lockRect(d) {
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  const a = w.addStack();
  text(a, `${d.weight} → ${d.goalWeight}`, 15, C.white, "bold");
  a.addSpacer(4);
  text(a, `· ${d.toGo} kg to go`, 12, C.dim, "semibold");
  a.addSpacer();
  text(w, gymLine(d), 12, C.white, "semibold");
  const gymNext = d.gymDayToday && !d.gymToday ? `Today Day ${d.nextDay}` : `Next Day ${d.nextDay}`;
  text(w, `${d.protein}/${d.proteinTarget} g protein · ${gymNext}`, 11, C.dim);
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
  text(w, `${d.gymToday ? "Gym ✓" : d.daysSinceGym === null ? "No gym yet" : `${d.daysSinceGym}d since gym`} · ${d.protein}/${d.proteinTarget}g`, 12, C.white);
  return w;
}

// ---------- run ----------

async function build(family) {
  const key = await getKey();
  if (!key) return errorWidget("Open Scriptable and tap ▶ on Gym to enter your password.");
  const raw = await loadData(key);
  if (raw.error) return errorWidget(raw.error);
  // Defaults keep the widget readable if the app adds or renames a field.
  const d = { protein: 0, proteinTarget: 160, water: 0, waterTarget: 4, steps: 0, stepsTarget: 8000, gymPerWeek: 3, gymDaysThisWeek: 0, gymDaysThisMonth: 0, goalPct: 0, ...raw };
  const w =
    family === "small" ? small(d)
    : family === "large" ? large(d)
    : family === "accessoryRectangular" ? lockRect(d)
    : family === "accessoryCircular" ? lockCircle(d)
    : family === "accessoryInline" ? lockInline(d)
    : medium(d);
  w.url = APP;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (d.stale && !family.startsWith("accessory")) {
    w.addSpacer(2);
    text(w, "offline · last data", 9, C.dim);
  }
  return w;
}

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || "medium"));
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
    const w = await build(fam);
    if (fam === "small") await w.presentSmall();
    else if (fam === "large") await w.presentLarge();
    else await w.presentMedium();
  }
}
Script.complete();
