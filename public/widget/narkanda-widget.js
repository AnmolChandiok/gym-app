// Narkanda widget for Scriptable (free on the App Store). v3: 30 kg year track, serious look + a live "battle" that
// changes with the time of day, ticks every second on the widget, and has buttons you can tap.
// Built for the Large size (the biggest Home Screen widget iPhone allows); also Medium, Small, Lock Screen.
// 1. Open Scriptable, tap +, paste the script from the Gym app (Progress → Widgets), name it "Narkanda".
// 2. Tap ▶ once. It uses the same app password as the Gym widget (saved in your iPhone Keychain).
// 3. Long-press the Home Screen → Edit → Add Widget → Scriptable → Large → long-press it →
//    Edit Widget → Script: Narkanda. Numbers refresh when iOS allows (about every 15–30 min);
//    the battle timer ticks live.

const APP = "https://gym-app-bay-zeta.vercel.app";
const KEY = "gym-app-key";
const CACHE = "narkanda-widget-cache.json";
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

function battleCard(w, d, inner) {
  const b = battle(d);
  const card = w.addStack();
  card.layoutVertically();
  card.size = new Size(inner, 0);
  card.setPadding(S.s + 2, S.m, S.s + 2, S.m);
  card.cornerRadius = 14;
  card.backgroundColor = new Color(LOOK.a, 0.14);
  card.borderColor = new Color(LOOK.a, 0.85);
  card.borderWidth = 1;
  const top = row(card);
  const dot = top.addStack();
  dot.size = new Size(7, 7);
  dot.cornerRadius = 3.5;
  dot.backgroundColor = C.red;
  top.addSpacer(6);
  text(top, b.tag, 11, C.ember, "heavy");
  top.addSpacer();
  liveTimer(top, b.until, 16, C.white);
  top.addSpacer(4);
  text(top, b.label, 10, C.dim, "semibold");
  card.addSpacer(S.xs);
  text(card, b.title, 13, C.white, "bold", 2);
  card.addSpacer(S.s);
  const btns = row(card);
  const bw = Math.floor((inner - 2 * S.m - S.s) / 2);
  button(btns, b.buttons[0][0], b.buttons[0][1], b.buttons[0][2], bw, true);
  btns.addSpacer(S.s);
  button(btns, b.buttons[1][0], b.buttons[1][1], b.buttons[1][2], bw, false);
  return b;
}

function large(d) {
  const n = d.narkanda;
  const ms = n.milestone;
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.l, S.l, S.m + 2, S.l);
  const inner = widgetWidth() - 2 * S.l;

  // header
  const head = row(w);
  text(head, "NARKANDA", 12, C.bone, "heavy");
  head.addSpacer(6);
  text(head, `· ${LOOK.tag}`, 11, C.faint, "bold");
  head.addSpacer();
  text(head, "17·12·2027", 11, C.dim, "mono");
  w.addSpacer(S.xs);

  // hero: days left | mountain
  const hero = row(w);
  const hl = hero.addStack();
  hl.layoutVertically();
  const big = hl.addStack();
  big.bottomAlignContent();
  text(big, daysLeft(), 44, C.white, "heavy");
  big.addSpacer(S.xs);
  text(big, "din", 15, C.dim, "bold");
  text(hl, `${n.kgLost} kg gaye · ${n.weight} kg abhi`, 11, C.steel, "semibold");
  hero.addSpacer();
  hero.addImage(mountain(140, 58, n.finalPct)).imageSize = new Size(140, 58);
  w.addSpacer(S.s);

  // the live battle
  const b = battleCard(w, d, inner);
  w.addSpacer(S.s);

  // two tracks, side by side to save height
  const tw = Math.floor((inner - S.m) / 2);
  const tr = row(w);
  track(tr, `JULY · ${ms.kg}`, ms.done ? "✓" : `${ms.kgLeft} kg`, ms.done ? "110 cross" : `${ms.daysLeft} din · ${ms.neededPerWeek ?? 0}/hafta`, ms.pct, tw);
  tr.addSpacer(S.m);
  if (n.year) track(tr, `IS SAAL · ${n.year.kg}`, n.year.done ? "✓" : `${n.year.kgLeft} kg`, `${n.year.kgDone}/30 gaye · ${n.year.neededPerWeek ?? 0}/hafta`, n.year.pct, tw);
  else track(tr, `FINAL · ${n.finalKg}`, `${n.kgLeftFinal} kg`, `${n.startKg} → ${n.weight}`, n.finalPct, tw);
  w.addSpacer(S.s);

  // AI line
  const l = aiLine(d);
  const box = w.addStack();
  box.layoutVertically();
  box.size = new Size(inner, 0);
  const lt = row(box);
  const rule = lt.addStack();
  rule.size = new Size(3, 30);
  rule.cornerRadius = 1.5;
  rule.backgroundColor = C.red;
  lt.addSpacer(S.s);
  const lc = lt.addStack();
  lc.layoutVertically();
  text(lc, l.title, 13, C.white, "heavy", 1);
  text(lc, l.body, 11, C.dim, "semibold", 2);
  w.addSpacer();

  // footer: today's numbers
  const f = row(w);
  const gym = d.gymToday ? "Gym ✓" : d.gymDayToday ? "Gym ✗" : "Rest";
  text(f, gym, 11, d.gymToday ? C.bone : d.gymDayToday ? C.ember : C.dim, "bold");
  f.addSpacer(S.s);
  text(f, `${d.protein}/${d.proteinTarget} g`, 11, C.white, "semibold");
  f.addSpacer(S.s);
  text(f, `${d.water}/${d.waterTarget} L`, 11, C.steel, "semibold");
  f.addSpacer(S.s);
  text(f, `${d.gymDaysThisWeek}/${d.gymPerWeek} hafta`, 11, C.dim, "semibold");
  f.addSpacer();
  const df = new DateFormatter();
  df.dateFormat = "h:mm a";
  text(f, `${d.stale ? "offline " : ""}${df.string(d.fetchedAt ? new Date(d.fetchedAt) : new Date())}`, 10, C.faint, "semibold");

  // Re-draw at the next switch point so the battle changes on time.
  w.refreshAfterDate = new Date(Math.min(b.switchAt.getTime(), Date.now() + 15 * 60 * 1000));
  return w;
}

function medium(d) {
  const n = d.narkanda;
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.m + 2, S.l, S.m + 2, S.l);
  const inner = widgetWidth() - 2 * S.l;
  const top = row(w);
  text(top, `${daysLeft()}`, 22, C.white, "heavy");
  top.addSpacer(4);
  text(top, "din · NARKANDA", 11, C.dim, "bold");
  top.addSpacer();
  text(top, `110 tak ${n.milestone.kgLeft} kg`, 12, C.bone, "bold");
  w.addSpacer(S.s);
  const b = battleCard(w, d, inner);
  w.refreshAfterDate = new Date(Math.min(b.switchAt.getTime(), Date.now() + 15 * 60 * 1000));
  return w;
}

function small(d) {
  const n = d.narkanda;
  const b = battle(d);
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.m, S.m, S.m, S.m);
  text(w, "NARKANDA", 11, C.bone, "heavy");
  const big = w.addStack();
  big.bottomAlignContent();
  text(big, daysLeft(), 32, C.white, "heavy");
  big.addSpacer(S.xs);
  text(big, "din", 12, C.dim, "bold");
  w.addSpacer(S.xs);
  text(w, b.tag, 10, C.ember, "heavy");
  liveTimer(w, b.until, 15, C.white);
  w.addSpacer();
  text(w, `110 tak ${n.milestone.kgLeft} kg`, 11, C.dim, "bold");
  w.url = runUrl(b.buttons[0][2]);
  w.refreshAfterDate = new Date(Math.min(b.switchAt.getTime(), Date.now() + 15 * 60 * 1000));
  return w;
}

function lockRect(d) {
  const n = d.narkanda;
  const b = battle(d);
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  const a = row(w);
  sym(a, "mountain.2.fill", 12, C.white);
  a.addSpacer(4);
  text(a, `Narkanda ${daysLeft()} din`, 14, C.white, "bold");
  a.addSpacer();
  const c = row(w);
  text(c, `${b.tag} `, 11, C.white, "heavy");
  liveTimer(c, b.until, 11, C.white);
  c.addSpacer();
  const e = row(w);
  text(e, `110 tak ${n.milestone.kgLeft} kg · 80 tak ${n.kgLeftFinal}`, 11, C.dim, "semibold");
  e.addSpacer();
  w.refreshAfterDate = new Date(Math.min(b.switchAt.getTime(), Date.now() + 15 * 60 * 1000));
  return w;
}

function lockInline(d) {
  const w = new ListWidget();
  text(w, `Narkanda ${daysLeft()}d · 110 tak ${d.narkanda.milestone.kgLeft} kg`, 12, C.white);
  return w;
}

function lockCircle(d) {
  const w = new ListWidget();
  const s = w.addStack();
  s.layoutVertically();
  s.centerAlignContent();
  const r1 = s.addStack();
  r1.addSpacer();
  text(r1, daysLeft(), 15, C.white, "heavy");
  r1.addSpacer();
  const r2 = s.addStack();
  r2.addSpacer();
  text(r2, "din", 10, C.white, "semibold");
  r2.addSpacer();
  return w;
}

async function build(family) {
  const key = await getKey();
  if (!key) return errorWidget("Open Scriptable and tap ▶ on Narkanda to enter your password.");
  const raw = await loadData(key);
  if (raw.error) return errorWidget(raw.error);
  if (!raw.narkanda) return errorWidget("Update the Gym app first: the Narkanda data isn't there yet.");
  const d = { protein: 0, proteinTarget: 160, water: 0, waterTarget: 4, steps: 0, gymPerWeek: 3, gymDaysThisWeek: 0, cravingsToday: 0, ...raw };
  const w =
    family === "large" || family === "extraLarge" ? large(d)
    : family === "small" ? small(d)
    : family === "accessoryRectangular" ? lockRect(d)
    : family === "accessoryInline" ? lockInline(d)
    : family === "accessoryCircular" ? lockCircle(d)
    : medium(d);
  if (!w.url) w.url = `${APP}/?go=narkanda`;
  if (!w.refreshAfterDate) w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  return w;
}

const action = typeof args !== "undefined" && args.queryParameters ? args.queryParameters.action : null;

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || "large"));
} else if (action) {
  // Tapped a battle button: log it, answer back, and get out of the way.
  let msg;
  try {
    const key = await getKey();
    if (!key) throw new Error("Enter your password first: open Narkanda in Scriptable and tap ▶.");
    let a = action;
    if (a === "protein") {
      const pick = new Alert();
      pick.title = "Kya khaya?";
      const opts = [["whey", "Whey scoop · 24 g"], ["eggs", "3 eggs · 18 g"], ["paneer", "Paneer 100 g · 18 g"], ["soya", "Soya chunks 50 g · 26 g"], ["dahi", "Dahi 200 g · 7 g"]];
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
    n.title = "Narkanda";
    n.body = msg;
    await n.schedule();
  }
  App.close();
} else {
  const menu = new Alert();
  menu.title = "Narkanda widget";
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
