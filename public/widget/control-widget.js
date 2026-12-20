// Control widget for Scriptable: today's Instagram and YouTube opens, whether the gym lock is on,
// the gym timer, the Narkanda countdown, the 30 kg goal and two buttons. Large, Medium, Small, Lock Screen.
// Opens are counted by the gym gate Shortcuts automations (Gym app → Progress → Setup → Gym gate).
// 1. Scriptable → + → paste the script from the Gym app (Progress → Setup → Control widget), name it "Control".
// 2. Tap ▶ once (same password as the Gym widget). 3. Add a Scriptable widget → Edit Widget → Script: Control.

const APP = "https://gym-app-bay-zeta.vercel.app";
const KEY = "gym-app-key";
const CACHE = "control-widget-cache.json";
const NARKANDA = "2027-12-17";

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

// Graphite, bone white, one blood-red accent. No green.
const C = {
  bone: new Color("#F2EFE8"),
  white: Color.white(),
  red: new Color(LOOK.a),
  ember: new Color(LOOK.b),
  steel: new Color("#8E9AA6"),
  dim: new Color("#FFFFFF", 0.78),
  faint: new Color("#FFFFFF", 0.56),
  track: new Color("#FFFFFF", 0.3),
  glass: new Color("#FFFFFF", 0.08),
  line: new Color("#FFFFFF", 0.22),
  ink: new Color("#0B0B0C"),
};
const S = { xs: 4, s: 8, m: 12, l: 16 };
const runUrl = (action) => `scriptable:///run/${encodeURIComponent(Script.name())}?action=${action}`;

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
    const r = new Request(`${APP}/api/summary?t=${Date.now()}`);
    r.headers = { "x-app-key": key, "cache-control": "no-cache" };
    r.timeoutInterval = 12;
    const d = await r.loadJSON();
    if (r.response.statusCode === 401) return { error: "Wrong password. Open Scriptable → Narkanda → Change password." };
    if (!d || !d.narkanda) throw new Error("bad response");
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
  if (r.response.statusCode === 401) throw new Error("Wrong password. Run Narkanda → Change password.");
  if (!j.ok) throw new Error(j.error || "Couldn't save.");
  return j.message;
}

// Days to 17 Dec 2027 counted on the phone, so the number is right even with old data.
function daysLeft() {
  const end = new Date(`${NARKANDA}T00:00:00+05:30`).getTime();
  return Math.max(0, Math.ceil((end - Date.now()) / 86400000));
}

function at(h, m = 0, plusDays = 0) {
  const x = new Date();
  x.setDate(x.getDate() + plusDays);
  x.setHours(h, m, 0, 0);
  return x;
}

/**
 * The battle: what he's fighting right now, a live timer for how long it lasts, and two buttons.
 * Changes with the clock (the widget is re-drawn at each switch point) and with what he's logged.
 */
function battle(d) {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  const gymPending = d.gymDayToday && !d.gymToday && !d.atGym;
  const cr = d.cravingsToday || 0;
  if (h >= 21.5 || h < 5) {
    return {
      tag: "KITCHEN BAND",
      title: "Ab jo khaya, woh Narkanda pe chadhega.",
      until: h >= 21.5 ? at(6, 0, 1) : at(6),
      label: "subah tak",
      buttons: [
        ["flame", cr ? `Craving haraya · ${cr}` : "Craving haraya", "craving"],
        ["checkmark.seal", "Din clean tha", "clean"],
      ],
      switchAt: h >= 21.5 ? at(5, 0, 1) : at(5),
    };
  }
  if (gymPending && h < 10) {
    return {
      tag: "GYM WINDOW",
      title: "Track pe jo hansa tha, woh abhi so raha hai. Tu uth.",
      until: at(10),
      label: "baaki",
      buttons: [
        ["figure.walk.arrival", "Pahunch gaya", "checkin"],
        ["fork.knife", "Protein", "protein"],
      ],
      switchAt: at(10),
    };
  }
  if (h >= 17 && h < 20.5) {
    return {
      tag: "BHOOKH KA GHANTA",
      title: "6 baje wali bhookh har din jeetti hai. Aaj nahi.",
      until: at(20, 30),
      label: "tak tikna hai",
      buttons: [
        ["flame", cr ? `Craving haraya · ${cr}` : "Craving haraya", "craving"],
        ["exclamationmark.bubble", "Bahar ka kha liya", "off"],
      ],
      switchAt: at(20, 30),
    };
  }
  if (gymPending) {
    return {
      tag: "GYM ABHI BHI ZINDA",
      title: "Subah gaya nahi. Shaam ko 40 min. Bahana nahi.",
      until: at(21),
      label: "aaj ka mauka",
      buttons: [
        ["figure.walk.arrival", "Gym pahunch gaya", "checkin"],
        ["drop", "+0.5 L", "water"],
      ],
      switchAt: h < 17 ? at(17) : at(21),
    };
  }
  return {
    tag: "AAJ KA DIN",
    title: "Har raat Narkanda ek din paas aata hai. Tu bhi aa.",
    until: at(24),
    label: "din baaki",
    buttons: [
      ["fork.knife", "Protein", "protein"],
      ["drop", "+0.5 L", "water"],
    ],
    switchAt: h < 17 ? at(17) : at(21, 30),
  };
}

// ---------- look ----------

function backdrop(w) {
  const g = new LinearGradient();
  g.colors = LOOK.bg.map((c) => new Color(c));
  g.locations = [0, 0.55, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
}

function text(stack, s, size, color, weight = "medium", lines = 1) {
  const t = stack.addText(String(s));
  t.font =
    weight === "heavy" ? Font.heavySystemFont(size)
    : weight === "bold" ? Font.boldSystemFont(size)
    : weight === "semibold" ? Font.semiboldSystemFont(size)
    : weight === "mono" ? Font.boldMonospacedSystemFont(size)
    : Font.mediumSystemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.8;
  return t;
}

function row(parent) {
  const r = parent.addStack();
  r.centerAlignContent();
  return r;
}

function glass(stack, radius = 14) {
  stack.backgroundColor = C.glass;
  stack.borderColor = C.line;
  stack.borderWidth = 1;
  stack.cornerRadius = radius;
}

function sym(stack, name, size, color) {
  const s = SFSymbol.named(name);
  if (!s) return;
  s.applyFont(Font.semiboldSystemFont(size));
  const i = stack.addImage(s.image);
  i.imageSize = new Size(size, size);
  i.tintColor = color;
}

function bar(value, w, h, color) {
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const p = new Path();
  p.addRoundedRect(new Rect(0, 0, w, h), h / 2, h / 2);
  dc.addPath(p);
  dc.setFillColor(C.track);
  dc.fillPath();
  const v = Math.max(0, Math.min(1, value || 0));
  if (v > 0.005) {
    const q = new Path();
    q.addRoundedRect(new Rect(0, 0, Math.max(h, w * v), h), h / 2, h / 2);
    dc.addPath(q);
    dc.setFillColor(color);
    dc.fillPath();
  }
  return dc.getImage();
}

/** Graphite ridge, snow cap, the trail as dots (walked part white), a red dot where he is now. */
function mountain(w, h, pct) {
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const ridge = new Path();
  ridge.move(new Point(0, h));
  ridge.addLine(new Point(w * 0.18, h * 0.55));
  ridge.addLine(new Point(w * 0.3, h * 0.7));
  ridge.addLine(new Point(w * 0.55, h * 0.06));
  ridge.addLine(new Point(w * 0.72, h * 0.5));
  ridge.addLine(new Point(w * 0.82, h * 0.35));
  ridge.addLine(new Point(w, h));
  ridge.closeSubpath();
  dc.addPath(ridge);
  dc.setFillColor(new Color("#FFFFFF", 0.18));
  dc.fillPath();
  const cap = new Path();
  cap.move(new Point(w * 0.47, h * 0.21));
  cap.addLine(new Point(w * 0.55, h * 0.06));
  cap.addLine(new Point(w * 0.62, h * 0.23));
  cap.addLine(new Point(w * 0.57, h * 0.19));
  cap.addLine(new Point(w * 0.54, h * 0.25));
  cap.addLine(new Point(w * 0.51, h * 0.19));
  cap.closeSubpath();
  dc.addPath(cap);
  dc.setFillColor(new Color("#FFFFFF", 0.7));
  dc.fillPath();
  const from = new Point(w * 0.04, h * 0.96);
  const to = new Point(w * 0.55, h * 0.08);
  const n = 22;
  const v = Math.max(0, Math.min(1, pct || 0));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = from.x + (to.x - from.x) * t + Math.sin(t * Math.PI * 3) * w * 0.03;
    const y = from.y + (to.y - from.y) * t;
    dc.setFillColor(t <= v ? C.bone : C.faint);
    dc.fillEllipse(new Rect(x - 1.5, y - 1.5, 3, 3));
  }
  const px = from.x + (to.x - from.x) * v + Math.sin(v * Math.PI * 3) * w * 0.03;
  const py = from.y + (to.y - from.y) * v;
  dc.setFillColor(new Color(LOOK.a, 0.3));
  dc.fillEllipse(new Rect(px - 8, py - 8, 16, 16));
  dc.setFillColor(C.red);
  dc.fillEllipse(new Rect(px - 4.5, py - 4.5, 9, 9));
  // a small flag on the summit
  dc.setFillColor(C.red);
  const f = new Path();
  f.move(new Point(to.x, to.y - 2));
  f.addLine(new Point(to.x + 9, to.y + 1));
  f.addLine(new Point(to.x, to.y + 4));
  f.closeSubpath();
  dc.addPath(f);
  dc.fillPath();
  return dc.getImage();
}

function widgetWidth() {
  const w = typeof Device !== "undefined" ? Device.screenSize().width : 402;
  return w >= 440 ? 370 : w >= 428 ? 364 : w >= 414 ? 360 : w >= 402 ? 348 : w >= 390 ? 338 : 329;
}

function errorWidget(msg) {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.l, S.l, S.l, S.l);
  text(w, "NARKANDA", 13, C.bone, "heavy");
  w.addSpacer(S.s);
  text(w, msg, 13, C.white, "semibold", 4);
  return w;
}

function track(parent, label, right, sub, value, width) {
  const t = parent.addStack();
  t.layoutVertically();
  const h = row(t);
  text(h, label, 11, C.dim, "bold");
  h.addSpacer();
  text(h, right, 13, C.white, "heavy");
  t.addSpacer(S.xs);
  t.addImage(bar(value, width, 5, C.bone)).imageSize = new Size(width, 5);
  t.addSpacer(3);
  text(t, sub, 10, C.faint, "semibold");
}

function aiLine(d) {
  const l = d.narkanda && d.narkanda.line;
  if (l && l.title) return l;
  return { title: "“Bhaiya, upar se ho aaye ho?”", body: "Is baar jawab track pe denge. Upar tak." };
}

function liveTimer(stack, until, size, color) {
  const t = stack.addDate(until);
  t.applyTimerStyle();
  t.font = Font.boldMonospacedSystemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  return t;
}

/** A tappable button (medium and large widgets): Scriptable opens, logs it, and closes again. */
function button(parent, symbol, label, action, width, primary) {
  const p = parent.addStack();
  p.size = new Size(width, 32);
  p.cornerRadius = 10;
  p.centerAlignContent();
  // No dark text on a light fill: Clear and Tinted looks turn all text white.
  if (primary) {
    p.backgroundColor = new Color(LOOK.a, 0.3);
    p.borderColor = C.red;
    p.borderWidth = 1.5;
  } else {
    p.backgroundColor = C.glass;
    p.borderColor = new Color("#FFFFFF", 0.35);
    p.borderWidth = 1;
  }
  p.addSpacer();
  sym(p, symbol, 12, C.white);
  p.addSpacer(5);
  text(p, label, 12, C.white, "bold");
  p.addSpacer();
  p.url = runUrl(action);
}

// ---------- sizes ----------


// ---------- control: opens, lock, gym, 30 kg ----------

function gymClock(d) {
  const now = new Date();
  const h = now.getHours() + now.getMinutes() / 60;
  const pending = d.gymDayToday && !d.gymToday && !d.atGym;
  if (pending && h < 10) return { until: at(10), label: "gym window", color: C.red };
  if (pending && h < 21) return { until: at(21), label: "aaj ka mauka", color: C.red };
  return { until: at(6, 0, 1), label: "agla gym", color: C.steel };
}

function opensCard(parent, d, width, big) {
  const o = d.opens || { instagram: 0, youtube: 0 };
  const g = d.gate || { locked: false };
  const card = parent.addStack();
  card.layoutVertically();
  card.size = new Size(width, 0);
  card.setPadding(S.s + 2, S.m, S.s + 2, S.m);
  card.cornerRadius = 14;
  if (g.locked) {
    card.backgroundColor = new Color(LOOK.a, 0.16);
    card.borderColor = new Color(LOOK.a, 0.85);
  } else glass(card);
  card.borderWidth = 1;
  const top = row(card);
  sym(top, g.locked ? "lock.fill" : "lock.open", 12, g.locked ? C.ember : C.steel);
  top.addSpacer(6);
  text(top, g.locked ? (g.until === "05:00" ? "LOCKED TILL 5 AM" : "LOCKED TILL CHECK-IN") : "OPEN", 11, g.locked ? C.ember : C.steel, "heavy");
  top.addSpacer();
  text(top, "AAJ KHOLA", 10, C.faint, "bold");
  card.addSpacer(S.xs);
  const r = row(card);
  const cell = (label, n) => {
    const c = r.addStack();
    c.bottomAlignContent();
    text(c, n, big ? 30 : 24, Color.white(), "heavy");
    c.addSpacer(5);
    text(c, label, 12, C.dim, "bold");
  };
  cell("Instagram", o.instagram);
  r.addSpacer();
  cell("YouTube", o.youtube);
  r.addSpacer();
}

function large(d) {
  const n = d.narkanda;
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.l, S.l, S.m + 2, S.l);
  const inner = widgetWidth() - 2 * S.l;

  const head = row(w);
  text(head, "CONTROL", 12, C.bone, "heavy");
  head.addSpacer(6);
  const df = new DateFormatter();
  df.dateFormat = "EEE d MMM";
  text(head, `· ${df.string(new Date()).toUpperCase()}`, 11, C.faint, "bold");
  head.addSpacer();
  text(head, "17·12·2027", 11, C.dim, "mono");
  w.addSpacer(S.xs);
  // A fresh line a few times a day (written by your app's AI), else today's tagline.
  const say = row(w);
  text(say, (d.lines && d.lines.control) || LOOK.tag.toLowerCase(), 13, C.ember, "bold");
  say.addSpacer();
  w.addSpacer(S.s);

  // countdown: days + live clock to midnight
  const cd = row(w);
  const mid = at(24);
  text(cd, Math.max(0, Math.round((new Date(`${NARKANDA}T00:00:00+05:30`) - mid) / 86400000)), 40, Color.white(), "heavy");
  cd.addSpacer(6);
  const cc = cd.addStack();
  cc.layoutVertically();
  text(cc, "din Narkanda", 12, C.dim, "bold");
  liveTimer(cc, mid, 18, C.red);
  cd.addSpacer();
  const gc = gymClock(d);
  const gs = cd.addStack();
  gs.layoutVertically();
  const gl = gs.addStack();
  gl.addSpacer();
  text(gl, d.gymToday ? "GYM ✓" : d.gymDayToday ? "GYM DAY" : "REST", 11, d.gymToday ? C.bone : d.gymDayToday ? C.ember : C.dim, "heavy");
  const gt = gs.addStack();
  gt.addSpacer();
  liveTimer(gt, gc.until, 15, gc.color);
  const gn = gs.addStack();
  gn.addSpacer();
  text(gn, gc.label, 10, C.faint, "bold");
  w.addSpacer(S.m);

  opensCard(w, d, inner, true);
  w.addSpacer(S.m);

  // 30 kg this year
  if (n && n.year) {
    track(w, `IS SAAL · 30 KG AUR → ${n.year.kg}`, n.year.done ? "✓" : `${n.year.kgLeft} kg baaki`, `${n.year.kgDone} of 30 kg · ${n.year.neededPerWeek ?? 0} kg / hafta`, n.year.pct, inner);
    w.addSpacer(S.m);
  }

  // buttons
  const b = row(w);
  const bw = Math.floor((inner - S.s) / 2);
  if (d.gymToday) button(b, "checkmark.seal", "Gym ho gaya", "clean", bw, false);
  else button(b, "figure.walk.arrival", "Check in", "checkin", bw, true);
  b.addSpacer(S.s);
  button(b, "flame", d.cravingsToday ? `Craving haraya · ${d.cravingsToday}` : "Craving haraya", "craving", bw, false);
  w.addSpacer();

  const f = row(w);
  text(f, `${d.protein}/${d.proteinTarget} g`, 11, C.white, "semibold");
  f.addSpacer(S.s);
  text(f, `${d.water}/${d.waterTarget} L`, 11, C.steel, "semibold");
  f.addSpacer(S.s);
  text(f, `${d.gymDaysThisWeek}/${d.gymPerWeek} hafta`, 11, C.dim, "semibold");
  f.addSpacer();
  const tf = new DateFormatter();
  tf.dateFormat = "h:mm a";
  text(f, `${d.stale ? "offline " : ""}${tf.string(d.fetchedAt ? new Date(d.fetchedAt) : new Date())}`, 10, C.faint, "semibold");
  return w;
}

function medium(d) {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.m + 2, S.l, S.m + 2, S.l);
  const inner = widgetWidth() - 2 * S.l;
  const top = row(w);
  text(top, "CONTROL", 12, C.bone, "heavy");
  top.addSpacer();
  const gc = gymClock(d);
  liveTimer(top, gc.until, 13, gc.color);
  top.addSpacer(4);
  text(top, gc.label, 10, C.dim, "bold");
  w.addSpacer(S.s);
  opensCard(w, d, inner, false);
  w.addSpacer(S.s);
  const b = row(w);
  const bw = Math.floor((inner - S.s) / 2);
  if (d.gymToday) button(b, "checkmark.seal", "Gym ho gaya", "clean", bw, false);
  else button(b, "figure.walk.arrival", "Check in", "checkin", bw, true);
  b.addSpacer(S.s);
  button(b, "flame", "Craving haraya", "craving", bw, false);
  return w;
}

function small(d) {
  const o = d.opens || { instagram: 0, youtube: 0 };
  const g = d.gate || { locked: false };
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.m, S.m, S.m, S.m);
  const top = row(w);
  sym(top, g.locked ? "lock.fill" : "lock.open", 13, g.locked ? C.ember : C.steel);
  top.addSpacer(5);
  text(top, g.locked ? "LOCKED" : "OPEN", 11, g.locked ? C.ember : C.steel, "heavy");
  top.addSpacer();
  w.addSpacer();
  const a = row(w);
  text(a, o.instagram, 28, Color.white(), "heavy");
  a.addSpacer(5);
  text(a, "Insta", 12, C.dim, "bold");
  a.addSpacer();
  const b = row(w);
  text(b, o.youtube, 28, Color.white(), "heavy");
  b.addSpacer(5);
  text(b, "YouTube", 12, C.dim, "bold");
  b.addSpacer();
  w.addSpacer();
  const gc = gymClock(d);
  const c = row(w);
  liveTimer(c, gc.until, 13, gc.color);
  c.addSpacer();
  w.url = d.gymToday ? `${APP}/?go=narkanda` : runUrl("checkin");
  return w;
}

function lockRect(d) {
  const o = d.opens || { instagram: 0, youtube: 0 };
  const g = d.gate || { locked: false };
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  const a = row(w);
  sym(a, g.locked ? "lock.fill" : "lock.open", 12, C.white);
  a.addSpacer(4);
  text(a, g.locked ? "Locked" : "Open", 14, C.white, "bold");
  a.addSpacer();
  const b = row(w);
  text(b, `Insta ${o.instagram} · YouTube ${o.youtube}`, 12, C.white, "semibold");
  b.addSpacer();
  const c = row(w);
  const gc = gymClock(d);
  liveTimer(c, gc.until, 12, C.white);
  c.addSpacer(4);
  text(c, gc.label, 11, C.dim, "semibold");
  c.addSpacer();
  return w;
}

function lockCircle(d) {
  const o = d.opens || { instagram: 0 };
  const w = new ListWidget();
  const s = w.addStack();
  s.layoutVertically();
  const r1 = s.addStack();
  r1.addSpacer();
  sym(r1, d.gate && d.gate.locked ? "lock.fill" : "lock.open", 12, C.white);
  r1.addSpacer();
  const r2 = s.addStack();
  r2.addSpacer();
  text(r2, o.instagram, 16, C.white, "heavy");
  r2.addSpacer();
  return w;
}

function lockInline(d) {
  const o = d.opens || { instagram: 0, youtube: 0 };
  const w = new ListWidget();
  text(w, `${d.gate && d.gate.locked ? "Locked" : "Open"} · Insta ${o.instagram} · YT ${o.youtube}`, 12, C.white);
  return w;
}

async function build(family) {
  const key = await getKey();
  if (!key) return errorWidget("Open Scriptable and tap ▶ on Control to enter your password.");
  const raw = await loadData(key);
  if (raw.error) return errorWidget(raw.error);
  const d = { protein: 0, proteinTarget: 160, water: 0, waterTarget: 4, gymPerWeek: 3, gymDaysThisWeek: 0, cravingsToday: 0, ...raw };
  const w =
    family === "large" || family === "extraLarge" ? large(d)
    : family === "small" ? small(d)
    : family === "accessoryRectangular" ? lockRect(d)
    : family === "accessoryInline" ? lockInline(d)
    : family === "accessoryCircular" ? lockCircle(d)
    : medium(d);
  if (!w.url) w.url = `${APP}/?go=narkanda`;
  // Redraw at the next lock switch point (10 AM, 9 PM, 11 PM, 5 AM) or in 15 minutes, whichever is first.
  const now = Date.now();
  const points = [at(5), at(10), at(21), at(23), at(5, 0, 1)].map((x) => x.getTime()).filter((t) => t > now);
  w.refreshAfterDate = new Date(Math.min(now + 15 * 60 * 1000, ...points));
  return w;
}

const action = typeof args !== "undefined" && args.queryParameters ? args.queryParameters.action : null;

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || "large"));
} else if (action) {
  let msg;
  try {
    const key = await getKey();
    if (!key) throw new Error("Enter your password first: open Control in Scriptable and tap ▶.");
    msg = await act(key, action);
  } catch (e) {
    msg = `Save nahi hua: ${e.message}`;
  }
  if (msg) {
    const n = new Notification();
    n.title = "Control";
    n.body = msg;
    await n.schedule();
  }
  App.close();
} else {
  const menu = new Alert();
  menu.title = "Control widget";
  menu.addAction("Preview large");
  menu.addAction("Preview medium");
  menu.addAction("Preview small");
  menu.addAction("Change password");
  menu.addCancelAction("Close");
  const i = await menu.present();
  if (i === 3) {
    if (Keychain.contains(KEY)) Keychain.remove(KEY);
    await getKey();
  } else if (i >= 0) {
    const fam = ["large", "medium", "small"][i];
    const w = await build(fam);
    if (fam === "large") await w.presentLarge();
    else if (fam === "small") await w.presentSmall();
    else await w.presentMedium();
  }
}
Script.complete();
