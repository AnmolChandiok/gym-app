// Quotes widget for Scriptable: a line for your own goals (Narkanda, 30 kg, the gym) that changes every
// hour, mixed with the latest line your Gym app's AI wrote for you. Small, Medium, Large, Lock Screen.
// It works even without your password (then it shows only the built-in lines).
// 1. Scriptable → + → paste the script from the Gym app (Progress → Setup → Quotes widget), name it "Quotes".
// 2. Tap ▶ once. 3. Add a Scriptable widget → Edit Widget → Script: Quotes.

const APP = "https://gym-app-bay-zeta.vercel.app";
const KEY = "gym-app-key";
const CACHE = "quotes-widget-cache.json";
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


// ---------- quotes ----------

// His own goals, in his app's voice. One changes every hour; the latest AI line shows when it's fresh.
const LINES = [
  ["Giving up is not in the blood, sir.", "It's not in the blood."],
  ["3 km. Upar tak.", "Usi track pe is baar rukna nahi hai."],
  ["“Bhaiya, upar se ho aaye ho?”", "Is baar jawab track pe denge."],
  ["16-17 kg gaye. Comfortable mat ho.", "Asli kaam ab shuru hua hai."],
  ["30 kg aur. Ek saal.", "Har hafta thoda, koi hafta zero nahi."],
  ["110 tak pahunch.", "July ko aaj se jeeta jaata hai."],
  ["Gym ka mood nahi hai?", "Mood ka kisi ne poocha nahi. Shoes pehen."],
  ["Aaj ka set, kal ka Narkanda.", "Ek din bhi chhoda to track lamba ho jaata hai."],
  ["6 baje bhookh aayegi.", "Tu pehle se taiyaar rehna. Protein office mein hi."],
  ["Discipline boring hai.", "Isi liye kaam karta hai."],
  ["Phone baad mein.", "Pehle woh insaan ban jo upar tak chadhta hai."],
  ["Raat ka khana jeet liya to din jeet liya.", "Kitchen band, kal subah gym."],
  ["Kal bhi uthna hai. Kal bhi jaana hai.", "Bas yahi poora plan hai."],
  ["Tera competition kal wala tu hai.", "Aaj usse ek rep zyada."],
  ["Stamina dheere aata hai.", "Par aata zaroor hai, agar tu aata rahe."],
  ["Sasta kapda bhi fit aayega.", "Bas har roz thoda sa."],
  ["Camera phir se uthaana hai.", "Uske liye pehle khud ko uthaana hai."],
  ["No zero days.", "10 minute walk bhi gym hai aaj."],
  ["Craving 15 minute ki hoti hai.", "Paani pi, 15 minute ruk, phir dekh."],
  ["Narkanda wait kar raha hai.", "Aur is baar tu upar se wapas aayega."],
];

// Every hour, in turn: a line the AI wrote for your widgets, your latest AI notification, a built-in line.
function pick(d) {
  const hour = Math.floor(Date.now() / 3600000);
  const w = d.lines && d.lines.quote;
  const l = d.narkanda && d.narkanda.line;
  const freshPush = l && l.title && l.at && Date.now() - l.at < 4 * 3600 * 1000;
  if (hour % 3 === 0 && w && w.title) return { title: w.title, body: w.body, ai: true };
  if (hour % 3 === 1 && freshPush) return { title: l.title, body: l.body, ai: true };
  const [title, body] = LINES[(hour + LOOKS.indexOf(LOOK) * 7) % LINES.length];
  return { title, body, ai: false };
}

function quoteWidget(d, family) {
  const q = pick(d);
  const n = d.narkanda;
  const w = new ListWidget();
  backdrop(w);
  const big = family === "large" || family === "extraLarge";
  const sm = family === "small";
  w.setPadding(S.l, S.l, S.l, S.l);
  const top = row(w);
  const rule = top.addStack();
  rule.size = new Size(16, 3);
  rule.cornerRadius = 1.5;
  rule.backgroundColor = C.red;
  top.addSpacer(6);
  text(top, q.ai ? "AAJ KE LIYE" : "YAAD RAKH", 11, C.ember, "heavy");
  top.addSpacer();
  w.addSpacer();
  text(w, q.title, big ? 30 : sm ? 17 : 22, Color.white(), "heavy", big ? 4 : 3);
  w.addSpacer(S.s);
  text(w, q.body, big ? 15 : sm ? 11 : 13, C.dim, "semibold", big ? 3 : 2);
  w.addSpacer();
  if (!sm && n) {
    const f = row(w);
    text(f, `${daysLeft()} din Narkanda`, 11, C.bone, "bold");
    f.addSpacer(S.s);
    if (n.year) text(f, `· ${n.year.kgLeft} kg baaki`, 11, C.faint, "bold");
    f.addSpacer();
  }
  w.url = `${APP}/?go=narkanda`;
  // A new line every hour.
  const next = new Date();
  next.setMinutes(60, 0, 0);
  w.refreshAfterDate = next;
  return w;
}

function lockQuote(d) {
  const q = pick(d);
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  text(w, q.title, 13, Color.white(), "bold", 2);
  text(w, q.body, 11, C.dim, "semibold", 1);
  const next = new Date();
  next.setMinutes(60, 0, 0);
  w.refreshAfterDate = next;
  return w;
}

async function build(family) {
  const key = await getKey();
  const raw = key ? await loadData(key) : {};
  const d = raw && !raw.error ? raw : {};
  if (family === "accessoryRectangular") return lockQuote(d);
  if (family === "accessoryInline") {
    const w = new ListWidget();
    text(w, pick(d).title, 12, Color.white(), "semibold");
    return w;
  }
  if (family === "accessoryCircular") {
    const w = new ListWidget();
    const s1 = w.addStack();
    s1.layoutVertically();
    const r1 = s1.addStack();
    r1.addSpacer();
    sym(r1, "mountain.2.fill", 14, Color.white());
    r1.addSpacer();
    const r2 = s1.addStack();
    r2.addSpacer();
    text(r2, daysLeft(), 14, Color.white(), "heavy");
    r2.addSpacer();
    return w;
  }
  return quoteWidget(d, family);
}

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || "medium"));
} else {
  const a = new Alert();
  a.title = "Quotes widget";
  ["Preview small", "Preview medium", "Preview large", "Change password"].forEach((x) => a.addAction(x));
  a.addCancelAction("Close");
  const i = await a.present();
  if (i === 3) {
    if (Keychain.contains(KEY)) Keychain.remove(KEY);
    await getKey();
  } else if (i === 0) await (await build("small")).presentSmall();
  else if (i === 1) await (await build("medium")).presentMedium();
  else if (i === 2) await (await build("large")).presentLarge();
}
Script.complete();
