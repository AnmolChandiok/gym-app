// Gym widget for Scriptable (free on the App Store). v4: serious graphite look, live gym timer on every size.
// 1. Open Scriptable, tap +, paste the script from the Gym app (Progress → Widgets), name it "Gym".
// 2. Tap ▶ once and enter your app password (stored in your iPhone Keychain).
// 3. Long-press the Home Screen → Edit → Add Widget → Scriptable → pick a size → long-press it →
//    Edit Widget → Script: Gym. Small widgets: set Parameter to gym, food or focus to choose what it shows.
// Medium and large widgets have buttons: tap +0.5 L, +Whey, Check in… Scriptable opens for a
// second, logs it, and closes again.

const APP = "https://gym-app-bay-zeta.vercel.app";
const KEY = "gym-app-key";
const CACHE = "gym-widget-cache.json";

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
  bg: new Color("#111113"),
  bg2: new Color("#1C1C1F"),
  card: new Color("#FFFFFF", 0.1),
  // Serious look (Dec 2026): graphite and bone white, one blood-red accent. Names kept so the
  // layout code below didn't have to change: "lime" is now bone, "mint" steel, "peach" ember.
  forest: new Color("#2A2A2D"),
  lime: new Color("#F2EFE8"),
  mint: new Color("#8E9AA6"),
  peach: new Color(LOOK.b),
  red: new Color(LOOK.a),
  white: Color.white(),
  ink: new Color("#121614"),
  dim: new Color("#FFFFFF", 0.78),
  faint: new Color("#FFFFFF", 0.56),
  track: new Color("#FFFFFF", 0.3),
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
    // A unique URL every refresh, so nothing on the phone can hand back an old copy.
    const r = new Request(`${APP}/api/summary?t=${Date.now()}`);
    r.headers = { "x-app-key": key, "cache-control": "no-cache" };
    r.timeoutInterval = 12;
    const d = await r.loadJSON();
    if (r.response.statusCode === 401) return { error: "Wrong password. Open Scriptable → Gym → Change password." };
    if (!d || typeof d.protein !== "number") throw new Error("bad response");
    d.fetchedAt = Date.now();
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

// ---------- look ----------

/** Deep green glass background, a little lighter at the top-left like light falling on it. */
function backdrop(w, tone = "green") {
  const g = new LinearGradient();
  g.colors =
    tone === "lime"
      ? [new Color("#2A2A2E"), new Color("#161618"), new Color("#0A0A0B")]
      : tone === "focus"
        ? [new Color("#1E1D25"), new Color("#121117"), new Color("#09090C")]
        : LOOK.bg.map((c) => new Color(c));
  g.locations = [0, 0.55, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
}

/** Apple-style activity rings: protein (lime) outside, water (mint), steps (peach) inside. */
function rings(values, size) {
  const colors = [C.lime, C.mint, C.peach];
  const width = Math.round(size * 0.12);
  const gap = Math.round(size * 0.025);
  const dc = new DrawContext();
  dc.size = new Size(size, size);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const cx = size / 2;
  values.forEach((value, i) => {
    const r = size / 2 - width / 2 - i * (width + gap);
    const arc = (from, to, col) => {
      const p = new Path();
      const steps = Math.max(2, Math.ceil((to - from) * 120));
      for (let k = 0; k <= steps; k++) {
        const a = -Math.PI / 2 + (from + ((to - from) * k) / steps) * Math.PI * 2;
        const pt = new Point(cx + r * Math.cos(a), cx + r * Math.sin(a));
        if (k === 0) p.move(pt);
        else p.addLine(pt);
      }
      dc.addPath(p);
      dc.setStrokeColor(col);
      dc.setLineWidth(width);
      dc.strokePath();
    };
    const base = colors[i];
    arc(0, 1, new Color(base.hex, 0.3));
    const v = Math.max(0, Math.min(1, value));
    if (v > 0.004) {
      arc(0, v, base);
      // round caps
      for (const t of [0, v]) {
        const a = -Math.PI / 2 + t * Math.PI * 2;
        const cap = new Path();
        cap.addEllipse(new Rect(cx + r * Math.cos(a) - width / 2, cx + r * Math.sin(a) - width / 2, width, width));
        dc.addPath(cap);
        dc.setFillColor(base);
        dc.fillPath();
      }
    } else {
      // a dot at 12 o'clock so an empty ring still looks intentional
      const cap = new Path();
      cap.addEllipse(new Rect(cx - width / 2, cx - r - width / 2, width, width));
      dc.addPath(cap);
      dc.setFillColor(new Color(base.hex, 0.55));
      dc.fillPath();
    }
  });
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

// Scriptable centres anything added straight to the widget: put such items in their own row.
const isWidget = (p) => typeof p.layoutVertically !== "function";

function text(stack, s, size, color, weight = "regular") {
  const host = isWidget(stack) ? stack.addStack() : stack;
  const t = host.addText(String(s));
  t.font =
    weight === "heavy" ? Font.heavyRoundedSystemFont(size)
    : weight === "bold" ? Font.boldRoundedSystemFont(size)
    : weight === "semibold" ? Font.semiboldRoundedSystemFont(size)
    : Font.mediumRoundedSystemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.85;
  if (host !== stack) host.addSpacer();
  return t;
}

function image(stack, img, w, h) {
  const host = isWidget(stack) ? stack.addStack() : stack;
  host.addImage(img).imageSize = new Size(w, h);
  if (host !== stack) host.addSpacer();
}

/** A native iOS SF Symbol, tinted. */
function sym(stack, name, size, color) {
  const s = SFSymbol.named(name);
  if (!s) return;
  s.applyFont(Font.semiboldSystemFont(size));
  const i = stack.addImage(s.image);
  i.imageSize = new Size(size, size);
  i.tintColor = color;
}

function row(parent) {
  const r = parent.addStack();
  r.centerAlignContent();
  return r;
}

/** Glass card: faint white fill + hairline border. */
function glass(stack, radius = 16) {
  stack.backgroundColor = new Color("#FFFFFF", 0.08);
  stack.borderColor = new Color("#FFFFFF", 0.22);
  stack.borderWidth = 1;
  stack.cornerRadius = radius;
}

/** A button: SF Symbol + label in a capsule. Taps run the action (medium/large widgets). */
function button(parent, symbol, label, action, { primary = false, size = 13, width = 0, url = null } = {}) {
  const p = parent.addStack();
  p.cornerRadius = 17;
  p.size = new Size(width, 34); // 34 pt tall: big enough to hit with a thumb on the Home Screen
  p.centerAlignContent();
  // No dark text on a light fill: Clear and Tinted looks turn all text white.
  if (primary) {
    p.backgroundColor = new Color(LOOK.a, 0.3);
    p.borderColor = C.red;
    p.borderWidth = 1.5;
  } else glass(p, 17);
  p.addSpacer();
  sym(p, symbol, size, C.white);
  p.addSpacer(5);
  text(p, label, size, C.white, "bold");
  p.addSpacer();
  if (action) p.url = runUrl(action);
  else if (url) p.url = url;
  return p;
}

/**
 * The three buttons: Water, Protein (asks which food), and the day's main action:
 * Check in on gym days, ✓ Gym once done, Clean day on rest days.
 */
function actionRow(parent, d, width) {
  const gap = 8;
  const bw = Math.floor((width - 2 * gap) / 3);
  const r = row(parent);
  button(r, "drop.fill", "+0.5 L", "water", { width: bw });
  r.addSpacer(gap);
  button(r, "fork.knife", "Protein", "protein", { width: bw });
  r.addSpacer(gap);
  if (d.gymToday) button(r, "checkmark", "Gym", null, { primary: true, width: bw, url: APP });
  else if (d.gymDayToday || d.atGym) button(r, "figure.walk.arrival", "Check in", "checkin", { primary: true, width: bw });
  else if (!d.eating) button(r, "checkmark.circle", "Clean day", "clean", { primary: true, width: bw });
  else button(r, "arrow.up.forward.app", "Open", null, { primary: true, width: bw, url: APP });
  return r;
}

/** This week as seven capsules with the day letter; filled lime = went to the gym. */
function weekStrip(parent, week, w, h, total = 0) {
  const s = parent.addStack();
  s.centerAlignContent();
  const n = (week || []).length || 7;
  // Even gaps that fill the given width (or a tidy default).
  const gap = total ? Math.max(3, Math.floor((total - n * w) / (n - 1))) : Math.max(3, Math.round(w * 0.22));
  (week || []).forEach((d, i) => {
    const c = s.addStack();
    c.size = new Size(w, h);
    c.cornerRadius = h / 2;
    c.centerAlignContent();
    if (d.gym) {
      c.backgroundColor = new Color(LOOK.a, 0.35);
      c.borderColor = C.red;
      c.borderWidth = 1.5;
    } else c.backgroundColor = new Color("#FFFFFF", d.future ? 0.08 : 0.16);
    if (d.today && !d.gym) {
      c.borderColor = C.white;
      c.borderWidth = 1.5;
    }
    c.addSpacer();
    if (d.gym) sym(c, "checkmark", Math.max(11, Math.round(h * 0.5)), C.white);
    else text(c, d.d, Math.max(11, Math.round(h * 0.48)), d.today ? C.white : C.dim, "bold");
    c.addSpacer();
    if (i < n - 1) s.addSpacer(gap);
  });
  return s;
}

const updated = (d) => {
  if (!d.time) return "";
  const [h, m] = d.time.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
/** "Updated 4 min ago": iOS keeps this ticking between refreshes, so you can see how fresh it is. */
function updatedAgo(stack, d, size = 11) {
  if (!d.fetchedAt) {
    text(stack, `Updated ${updated(d)}`, size, C.dim, "semibold");
    return;
  }
  text(stack, d.stale ? "Offline ·" : "Updated", size, d.stale ? C.peach : C.dim, "semibold");
  stack.addSpacer(3);
  const t = stack.addDate(new Date(d.fetchedAt));
  t.applyRelativeStyle();
  t.font = Font.semiboldRoundedSystemFont(size);
  t.textColor = d.stale ? C.peach : C.dim;
  t.lineLimit = 1;
}
const fmtK = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));
const dayName = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short" });

/**
 * The live clock, always on: what the next deadline is and a timer that ticks on the widget itself.
 * Gym day: until 10 AM (morning window), then until 9 PM (evening chance). Done or rest day: until the
 * next gym morning. At the gym: until it logs. Re-drawn at each switch point.
 */
function at(h, m = 0, plusDays = 0) {
  const x = new Date();
  x.setDate(x.getDate() + plusDays);
  x.setHours(h, m, 0, 0);
  return x;
}
function gymClock(d) {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  if (d.atGym && d.atGymMinutesLeft) {
    return { until: new Date(Date.now() + d.atGymMinutesLeft * 60000), label: "aur ruk, phir log", color: C.lime, switchAt: new Date(Date.now() + d.atGymMinutesLeft * 60000) };
  }
  const pending = d.gymDayToday && !d.gymToday && !d.atGym;
  if (pending && h < 10) return { until: at(10), label: "gym window", color: C.red, switchAt: at(10) };
  if (pending && h < 21) return { until: at(21), label: "aaj ka mauka", color: C.red, switchAt: at(21) };
  let next = d.nextGym ? new Date(`${d.nextGym.date}T06:00:00`) : null;
  if (!next || next <= now) next = at(24);
  const label = next.getHours() === 6 ? "agla gym" : "din baaki";
  return { until: next, label, color: C.mint, switchAt: next };
}
function liveTimer(stack, until, size, color, label) {
  const r = stack.addStack();
  r.centerAlignContent();
  sym(r, "timer", size - 1, color);
  r.addSpacer(4);
  const t = r.addDate(until);
  t.applyTimerStyle();
  t.font = Font.boldMonospacedSystemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  if (label) {
    r.addSpacer(4);
    text(r, label, size - 1, C.dim, "semibold");
  }
  return r;
}

function gymStatus(d) {
  if (d.atGym) return { big: "At Cult", sub: d.atGymMinutesLeft ? `Logs in ${d.atGymMinutesLeft} min` : "Logging…", symbol: "figure.strengthtraining.traditional", color: C.lime };
  if (d.gymToday) return { big: "Gym done", sub: `${d.gymDaysThisWeek} of ${d.gymPerWeek} this week`, symbol: "checkmark.seal.fill", color: C.lime };
  if (d.gymDayToday) return { big: "Go today", sub: `Day ${d.nextDay} · ${d.nextDayTitle}`, symbol: "dumbbell.fill", color: C.white };
  return { big: "Rest day", sub: d.nextGym ? `Next: ${d.nextGym.title.replace("Gym · ", "")}, ${dayName(d.nextGym.date)}` : "Recover well", symbol: "moon.zzz.fill", color: C.white };
}
const EAT = { clean: ["Clean", "checkmark.circle.fill", C.lime], off: ["Off plan", "xmark.circle.fill", C.peach], cheat: ["Cheat", "flame.fill", C.peach] };

function focusInfo(d) {
  const f = d.focus || { days: 0, best: 0, urges: 0, next: 1, progress: 0 };
  const line = f.days === 0 ? "Day 0 · fresh start" : `${f.next - f.days} to day ${f.next}`;
  return { ...f, line, urges: `${f.urges} ${f.urges === 1 ? "urge" : "urges"} beaten` };
}

/** "0/160 g" style with the first number bright. */
function stat(parent, symbol, color, value, target, unit, label) {
  const s = parent.addStack();
  s.layoutVertically();
  const top = s.addStack();
  top.centerAlignContent();
  sym(top, symbol, 11, color);
  top.addSpacer(4);
  text(top, label, 11, color, "semibold");
  s.addSpacer(S.xs);
  const v = s.addStack();
  v.bottomAlignContent();
  text(v, value, 18, C.white, "heavy");
  text(v, `/${target}${unit}`, 12, C.dim, "semibold");
  return s;
}

// ---------- layouts ----------

function errorWidget(msg) {
  const w = new ListWidget();
  w.url = APP;
  backdrop(w);
  const h = row(w);
  sym(h, "dumbbell.fill", 14, C.lime);
  h.addSpacer(6);
  text(h, "Gym", 15, C.lime, "bold");
  h.addSpacer();
  w.addSpacer(8);
  const t = text(w, msg, 12, C.white, "semibold");
  t.lineLimit = 4;
  return w;
}

function smallGym(d) {
  const w = new ListWidget();
  const g = gymStatus(d);
  backdrop(w, d.gymToday ? "lime" : "green");
  w.setPadding(14, 14, 14, 14);
  const top = row(w);
  sym(top, g.symbol, 15, C.lime);
  top.addSpacer();
  text(top, `${d.gymDaysThisWeek}/${d.gymPerWeek} this week`, 11, C.dim, "bold");
  w.addSpacer(10);
  weekStrip(w, d.week, 17, 17);
  w.addSpacer();
  text(w, g.big, 24, g.color, "heavy");
  const gc = gymClock(d);
  const tr = row(w);
  liveTimer(tr, gc.until, 12, gc.color, gc.label);
  tr.addSpacer();
  return w;
}

function smallFood(d) {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(14, 14, 14, 14);
  const top = row(w);
  const ringBox = top.addStack();
  ringBox.size = new Size(54, 54);
  ringBox.backgroundImage = ring(d.protein / d.proteinTarget, 54, C.lime, new Color(C.lime.hex, 0.3), 7);
  ringBox.centerAlignContent();
  sym(ringBox, "fork.knife", 16, C.lime);
  top.addSpacer(10);
  const t = top.addStack();
  t.layoutVertically();
  text(t, d.protein, 26, C.white, "heavy");
  text(t, `of ${d.proteinTarget} g`, 11, C.dim, "semibold");
  top.addSpacer();
  w.addSpacer();
  const items = d.food || [];
  if (!items.length) text(w, "Nothing yet today", 11, C.dim, "semibold");
  items.slice(0, 2).forEach((f) => {
    const r = row(w);
    text(r, f.name, 11, C.dim, "semibold");
    r.addSpacer();
    text(r, `${f.protein}g`, 11, C.white, "bold");
  });
  return w;
}

function smallFocus(d) {
  const w = new ListWidget();
  const f = focusInfo(d);
  backdrop(w, "focus");
  w.setPadding(14, 14, 14, 14);
  const top = row(w);
  sym(top, "lock.fill", 13, C.lime);
  top.addSpacer(5);
  text(top, "MIND CONTROL", 11, C.lime, "bold");
  top.addSpacer();
  w.addSpacer();
  const big = row(w);
  text(big, f.days, 44, C.white, "heavy");
  big.addSpacer(4);
  const u = big.addStack();
  u.layoutVertically();
  u.addSpacer(14);
  text(u, f.days === 1 ? "day" : "days", 14, C.dim, "bold");
  big.addSpacer();
  w.addSpacer(6);
  image(w, bar(f.progress, 140, 6, C.lime, new Color("#FFFFFF", 0.3)), 140, 6);
  w.addSpacer(5);
  text(w, f.line, 11, C.dim, "semibold");
  return w;
}

/**
 * Widget width in points for this iPhone (Apple's sizes): Medium and Large share it.
 * Designing to the real size stops iOS from shrinking text to make things fit.
 */
function widgetWidth() {
  const w = typeof Device !== "undefined" ? Device.screenSize().width : 393;
  return w >= 440 ? 370 : w >= 428 ? 364 : w >= 414 ? 360 : w >= 402 ? 348 : w >= 390 ? 338 : 329;
}
// One spacing scale for every gap: 4 · 8 · 12 · 16.
const S = { xs: 4, s: 8, m: 12, l: 16 };

function medium(d) {
  const w = new ListWidget();
  const g = gymStatus(d);
  const W = widgetWidth();
  const inner = W - 2 * S.l;
  backdrop(w, d.gymToday ? "lime" : "green");
  w.setPadding(S.l, S.l, S.l, S.l);

  const top = row(w);
  const left = top.addStack();
  left.layoutVertically();
  const h = left.addStack();
  h.centerAlignContent();
  sym(h, g.symbol, 16, C.lime);
  h.addSpacer(S.s);
  text(h, g.big, 22, g.color, "heavy");
  left.addSpacer(2);
  // The live timer takes the second line here (Medium has no room for both it and the plan line).
  const gcM = gymClock(d);
  liveTimer(left, gcM.until, 13, gcM.color, gcM.label);
  left.addSpacer(S.s);
  weekStrip(left, d.week, 22, 22, inner - 72 - S.m);
  top.addSpacer();
  const rb = top.addStack();
  rb.size = new Size(72, 72);
  rb.backgroundImage = rings([d.protein / d.proteinTarget, d.water / d.waterTarget, d.steps / d.stepsTarget], 72);

  w.addSpacer();
  actionRow(w, d, inner);
  return w;
}

function large(d) {
  const w = new ListWidget();
  const g = gymStatus(d);
  const W = widgetWidth();
  const inner = W - 2 * S.l;
  backdrop(w, d.gymToday ? "lime" : "green");
  w.setPadding(S.l, S.l, S.l, S.l);

  // 1. header: date · eating
  const head = row(w);
  const date = new Date(`${d.today}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
  text(head, date.toUpperCase(), 12, C.dim, "bold");
  head.addSpacer();
  const e = EAT[d.eating];
  if (e) {
    const chip = head.addStack();
    chip.backgroundColor = new Color(e[2].hex, 0.18);
    chip.cornerRadius = 10;
    chip.setPadding(3, 8, 3, 8);
    chip.centerAlignContent();
    sym(chip, e[1], 11, e[2]);
    chip.addSpacer(S.xs);
    text(chip, e[0], 11, e[2], "bold");
  }
  w.addSpacer(S.m);

  // 2. hero: status, plan and week | rings
  const ringSize = 84;
  const hero = row(w);
  const hl = hero.addStack();
  hl.layoutVertically();
  const t = hl.addStack();
  t.centerAlignContent();
  sym(t, g.symbol, 18, C.lime);
  t.addSpacer(S.s);
  text(t, g.big, 24, g.color, "heavy");
  hl.addSpacer(2);
  text(hl, g.sub, 13, C.dim, "semibold");
  const gcL = gymClock(d);
  hl.addSpacer(2);
  liveTimer(hl, gcL.until, 14, gcL.color, gcL.label);
  hl.addSpacer(S.m);
  weekStrip(hl, d.week, 24, 24, inner - ringSize - S.m);
  hero.addSpacer();
  const rb = hero.addStack();
  rb.size = new Size(ringSize, ringSize);
  rb.backgroundImage = rings([d.protein / d.proteinTarget, d.water / d.waterTarget, d.steps / d.stepsTarget], ringSize);
  w.addSpacer(S.l);

  // 3. numbers (the coloured labels double as the rings' legend)
  const nums = row(w);
  stat(nums, "fork.knife", C.lime, d.protein, d.proteinTarget, "g", "Protein");
  nums.addSpacer();
  stat(nums, "drop.fill", C.mint, d.water, d.waterTarget, "L", "Water");
  nums.addSpacer();
  stat(nums, "figure.walk", C.peach, fmtK(d.steps), fmtK(d.stepsTarget), "", "Steps");
  nums.addSpacer();
  stat(nums, "flame.fill", C.white, fmtK(d.kcal), fmtK(d.kcalTarget), "", "kcal");
  w.addSpacer(S.l);

  // 4. cards: food | mind control, same size and padding
  const cardW = Math.floor((inner - S.s) / 2);
  const cardH = 64;
  const mid = row(w);
  const food = mid.addStack();
  food.layoutVertically();
  glass(food, 14);
  food.setPadding(S.s + 2, S.m, S.s + 2, S.m);
  food.size = new Size(cardW, cardH);
  cardLabel(food, "fork.knife", "ATE TODAY");
  food.addSpacer(S.xs + 2);
  const items = d.food || [];
  if (!items.length) text(food, "Nothing yet", 12, C.dim, "semibold");
  items.slice(0, 2).forEach((it, i) => {
    if (i) food.addSpacer(2);
    const r = food.addStack();
    text(r, it.name, 12, C.dim, "semibold");
    r.addSpacer(S.xs);
    text(r, `${it.protein}g`, 12, C.white, "bold");
  });
  food.addSpacer();
  mid.addSpacer(S.s);
  const f = focusInfo(d);
  const fc = mid.addStack();
  fc.layoutVertically();
  glass(fc, 14);
  fc.setPadding(S.s + 2, S.m, S.s + 2, S.m);
  fc.size = new Size(cardW, cardH);
  cardLabel(fc, "lock.fill", "MIND CONTROL");
  fc.addSpacer(S.xs);
  const fb = fc.addStack();
  fb.bottomAlignContent();
  text(fb, f.days, 20, C.white, "heavy");
  fb.addSpacer(S.xs);
  text(fb, f.days === 1 ? "day" : "days", 12, C.dim, "bold");
  fb.addSpacer();
  text(fb, `best ${f.best}`, 11, C.dim, "semibold");
  fc.addSpacer();
  image(fc, bar(f.progress, cardW - 2 * S.m, 4, C.lime, new Color("#FFFFFF", 0.3)), cardW - 2 * S.m, 4);
  fc.url = runUrl("urge");
  w.addSpacer(S.l);

  // 5. buttons
  actionRow(w, d, inner);
  w.addSpacer(S.m);

  // 6. footer: weight progress · last updated
  const wr = row(w);
  text(wr, `${d.weight} → ${d.goalWeight} kg`, 12, C.white, "bold");
  wr.addSpacer(S.s);
  text(wr, d.narkanda ? `110 tak ${d.narkanda.milestone.kgLeft} · Narkanda ${d.narkanda.daysLeft}d` : `${d.toGo} to go`, 12, C.dim, "semibold");
  wr.addSpacer();
  updatedAgo(wr, d);
  w.addSpacer(S.xs + 2);
  image(w, bar(d.goalPct / 100, inner, 4, C.lime, new Color("#FFFFFF", 0.3)), inner, 4);
  return w;
}

/** Small caps label with an icon, used at the top of each card. */
function cardLabel(stack, symbol, label) {
  const r = stack.addStack();
  r.centerAlignContent();
  sym(r, symbol, 11, C.lime);
  r.addSpacer(S.xs + 1);
  text(r, label, 11, C.lime, "bold");
  r.addSpacer();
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
  const l2 = row(w);
  const gcR = gymClock(d);
  liveTimer(l2, gcR.until, 12, C.white, gcR.label);
  l2.addSpacer();
  const l3 = row(w);
  if (d.focus) {
    sym(l3, "lock.fill", 11, C.dim);
    l3.addSpacer(4);
  }
  text(l3, d.narkanda ? `Narkanda ${d.narkanda.daysLeft}d · 110 tak ${d.narkanda.milestone.kgLeft} kg` : d.focus ? `${d.focus.days}d · ${d.toGo} kg to go` : `${d.toGo} kg to go`, 11, C.dim, "semibold");
  l3.addSpacer();
  return w;
}

function lockCircle(d) {
  const w = new ListWidget();
  const s = w.addStack();
  s.size = new Size(60, 60);
  s.backgroundImage = ring(d.protein / d.proteinTarget, 60, C.white, new Color("#FFFFFF", 0.32), 6);
  s.centerAlignContent();
  s.layoutVertically();
  s.addSpacer();
  const r1 = s.addStack();
  r1.addSpacer();
  text(r1, d.protein, 16, C.white, "bold");
  r1.addSpacer();
  const r2 = s.addStack();
  r2.addSpacer();
  text(r2, "g", 11, C.white, "semibold");
  r2.addSpacer();
  s.addSpacer();
  return w;
}

function lockInline(d) {
  const w = new ListWidget();
  const g = d.gymToday ? "Gym ✓" : d.daysSinceGym === null ? "No gym yet" : `${d.daysSinceGym}d since gym`;
  text(w, `${g} · ${d.protein}/${d.proteinTarget}g${d.narkanda ? ` · Narkanda ${d.narkanda.daysLeft}d` : d.focus ? ` · mind ${d.focus.days}d` : ""}`, 12, C.white);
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
    : family === "large" || family === "extraLarge" ? large(d)
    : family === "accessoryRectangular" ? lockRect(d)
    : family === "accessoryCircular" ? lockCircle(d)
    : family === "accessoryInline" ? lockInline(d)
    : medium(d);
  w.url = w.url || APP;
  // a request: iOS decides the real timing. Also redraw at the clock's next switch point.
  w.refreshAfterDate = new Date(Math.min(gymClock(d).switchAt.getTime(), Date.now() + 5 * 60 * 1000));
  if (d.stale && !family.startsWith("accessory") && family !== "large") {
    w.addSpacer(2);
    text(w, "offline · last data", 11, C.dim);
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
    let a = action;
    if (a === "protein") {
      const pick = new Alert();
      pick.title = "Add protein";
      const opts = [["whey", "🥤 Whey scoop · 24 g"], ["eggs", "🥚 3 eggs · 18 g"], ["paneer", "🧀 Paneer 100 g · 18 g"], ["soya", "🫘 Soya chunks 50 g · 26 g"], ["dahi", "🥣 Dahi 200 g · 7 g"]];
      opts.forEach(([, l]) => pick.addAction(l));
      pick.addCancelAction("Cancel");
      const i = await pick.present();
      a = i < 0 ? null : opts[i][0];
    }
    msg = a ? await act(key, a) : null;
  } catch (e) {
    msg = `Save nahi hua: ${e.message}`;
  }
  if (msg) {
    const n = new Notification();
    n.title = "Gym";
    n.body = msg;
    await n.schedule();
  }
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
