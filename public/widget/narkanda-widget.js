// Narkanda widget for Scriptable (free on the App Store). Built for the Large size (the biggest
// Home Screen widget iPhone allows). Also works as Medium, Small and Lock Screen.
// 1. Open Scriptable, tap +, paste the script from the Gym app (Progress → Widgets), name it "Narkanda".
// 2. Tap ▶ once. It uses the same app password as the Gym widget (saved in your iPhone Keychain).
// 3. Long-press the Home Screen → Edit → Add Widget → Scriptable → Large → long-press it →
//    Edit Widget → Script: Narkanda. iOS refreshes widgets on its own schedule (about every 15–30 min).

const APP = "https://gym-app-bay-zeta.vercel.app";
const KEY = "gym-app-key";
const CACHE = "narkanda-widget-cache.json";
const NARKANDA = "2027-12-17";

const C = {
  lime: new Color("#D4F26A"),
  mint: new Color("#6EC9C2"),
  peach: new Color("#F5B79B"),
  red: new Color("#FF7A7F"),
  white: Color.white(),
  dim: new Color("#FFFFFF", 0.62),
  faint: new Color("#FFFFFF", 0.35),
  track: new Color("#FFFFFF", 0.14),
  glass: new Color("#FFFFFF", 0.07),
  line: new Color("#FFFFFF", 0.1),
};
const S = { xs: 4, s: 8, m: 12, l: 16 };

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

// Days to 17 Dec 2027 counted on the phone, so the number is right even with old data.
function daysLeft() {
  const end = new Date(`${NARKANDA}T00:00:00+05:30`).getTime();
  return Math.max(0, Math.ceil((end - Date.now()) / 86400000));
}

// ---------- look ----------

function backdrop(w) {
  const g = new LinearGradient();
  g.colors = [new Color("#1B3A2D"), new Color("#0E1D17"), new Color("#070C0A")];
  g.locations = [0, 0.55, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
}

function text(stack, s, size, color, weight = "medium", lines = 1) {
  const t = stack.addText(String(s));
  t.font =
    weight === "heavy" ? Font.heavyRoundedSystemFont(size)
    : weight === "bold" ? Font.boldRoundedSystemFont(size)
    : weight === "semibold" ? Font.semiboldRoundedSystemFont(size)
    : Font.mediumRoundedSystemFont(size);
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

/** The mountain: ridge, snow cap, a dotted trail to the top and a dot for where he is now. */
function mountain(w, h, pct) {
  const dc = new DrawContext();
  dc.size = new Size(w, h);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const ridge = new Path();
  ridge.move(new Point(0, h));
  ridge.addLine(new Point(w * 0.18, h * 0.55));
  ridge.addLine(new Point(w * 0.3, h * 0.7));
  ridge.addLine(new Point(w * 0.55, h * 0.08));
  ridge.addLine(new Point(w * 0.72, h * 0.5));
  ridge.addLine(new Point(w * 0.82, h * 0.35));
  ridge.addLine(new Point(w, h));
  ridge.closeSubpath();
  dc.addPath(ridge);
  dc.setFillColor(new Color("#FFFFFF", 0.08));
  dc.fillPath();
  const cap = new Path();
  cap.move(new Point(w * 0.47, h * 0.22));
  cap.addLine(new Point(w * 0.55, h * 0.08));
  cap.addLine(new Point(w * 0.62, h * 0.24));
  cap.addLine(new Point(w * 0.57, h * 0.2));
  cap.addLine(new Point(w * 0.54, h * 0.26));
  cap.addLine(new Point(w * 0.51, h * 0.2));
  cap.closeSubpath();
  dc.addPath(cap);
  dc.setFillColor(new Color("#FFFFFF", 0.55));
  dc.fillPath();
  // Trail from bottom-left to the peak, drawn as dots; the walked part is lime.
  const from = new Point(w * 0.04, h * 0.96);
  const to = new Point(w * 0.55, h * 0.1);
  const n = 22;
  const v = Math.max(0, Math.min(1, pct || 0));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = from.x + (to.x - from.x) * t + Math.sin(t * Math.PI * 3) * w * 0.03;
    const y = from.y + (to.y - from.y) * t;
    dc.setFillColor(t <= v ? C.lime : C.faint);
    dc.fillEllipse(new Rect(x - 1.6, y - 1.6, 3.2, 3.2));
  }
  const px = from.x + (to.x - from.x) * v + Math.sin(v * Math.PI * 3) * w * 0.03;
  const py = from.y + (to.y - from.y) * v;
  dc.setFillColor(C.lime);
  dc.fillEllipse(new Rect(px - 5, py - 5, 10, 10));
  return dc.getImage();
}

function widgetWidth() {
  const w = typeof Device !== "undefined" ? Device.screenSize().width : 393;
  return w >= 428 ? 364 : w >= 414 ? 360 : w >= 390 ? 338 : 329;
}

function errorWidget(msg) {
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.l, S.l, S.l, S.l);
  text(w, "Narkanda", 15, C.lime, "bold");
  w.addSpacer(S.s);
  text(w, msg, 13, C.white, "semibold", 4);
  return w;
}

function gymLine(d) {
  if (d.gymToday) return { label: "Gym ✓ ho gaya", color: C.lime, symbol: "checkmark.circle.fill" };
  if (d.atGym) return { label: "Gym pe ho", color: C.lime, symbol: "figure.strengthtraining.traditional" };
  if (d.gymDayToday) return { label: "Gym ✗ baaki hai", color: C.red, symbol: "xmark.circle.fill" };
  return { label: "Aaj rest day", color: C.dim, symbol: "moon.fill" };
}

function track(parent, label, right, sub, value, width) {
  const t = parent.addStack();
  t.layoutVertically();
  const h = row(t);
  text(h, label, 12, C.dim, "bold");
  h.addSpacer();
  text(h, right, 13, C.white, "heavy");
  t.addSpacer(S.xs);
  t.addImage(bar(value, width, 7, C.lime)).imageSize = new Size(width, 7);
  t.addSpacer(3);
  text(t, sub, 11, C.faint, "semibold");
}

function aiLine(d) {
  const l = d.narkanda && d.narkanda.line;
  if (l && l.title) return l;
  return { title: "“Bhaiya, upar se ho aaye ho?”", body: "Is baar jawab track pe denge. Upar tak." };
}

// ---------- sizes ----------

function large(d) {
  const n = d.narkanda;
  const ms = n.milestone;
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.l, S.l, S.l, S.l);
  const inner = widgetWidth() - 2 * S.l;

  // header
  const head = row(w);
  sym(head, "mountain.2.fill", 13, C.lime);
  head.addSpacer(S.xs + 2);
  text(head, "NARKANDA · IS BAAR UPAR TAK", 12, C.lime, "bold");
  head.addSpacer();
  text(head, "17 DEC 2027", 11, C.dim, "bold");
  w.addSpacer(S.s);

  // hero: days left | mountain
  const hero = row(w);
  const hl = hero.addStack();
  hl.layoutVertically();
  const big = hl.addStack();
  big.bottomAlignContent();
  text(big, daysLeft(), 44, C.white, "heavy");
  big.addSpacer(S.xs);
  text(big, "din", 16, C.dim, "bold");
  text(hl, `${n.kgLost} kg gaye · ${n.weight} kg abhi`, 12, C.lime, "semibold");
  hero.addSpacer();
  const mw = 150;
  hero.addImage(mountain(mw, 64, n.finalPct)).imageSize = new Size(mw, 64);
  w.addSpacer(S.m);

  // two tracks
  track(w, `JULY 2027 · ${ms.kg} KG`, ms.done ? "Ho gaya ✓" : `${ms.kgLeft} kg`, ms.done ? "110 cross. Ab Narkanda." : `${ms.daysLeft} din${ms.neededPerWeek ? ` · ${ms.neededPerWeek} kg/hafta chahiye` : ""}`, ms.pct, inner);
  w.addSpacer(S.s);
  track(w, `FINAL · ${n.finalKg} KG`, `${n.kgLeftFinal} kg`, `${n.startKg} → ${n.weight} kg`, n.finalPct, inner);
  w.addSpacer(S.m);

  // today
  const g = gymLine(d);
  const today = row(w);
  glass(today, 14);
  today.setPadding(S.s, S.m, S.s, S.m);
  today.size = new Size(inner, 0);
  sym(today, g.symbol, 14, g.color);
  today.addSpacer(S.xs + 2);
  text(today, g.label, 13, g.color, "bold");
  today.addSpacer();
  text(today, `${d.protein}/${d.proteinTarget} g`, 12, C.white, "bold");
  today.addSpacer(S.s);
  text(today, `${d.water}/${d.waterTarget} L`, 12, C.mint, "bold");
  today.addSpacer(S.s);
  const st = d.steps >= 1000 ? `${(d.steps / 1000).toFixed(1)}k` : d.steps;
  text(today, `${st} steps`, 12, C.peach, "bold");
  w.addSpacer(S.s);

  // AI line
  const l = aiLine(d);
  const box = w.addStack();
  box.layoutVertically();
  glass(box, 14);
  box.borderColor = new Color("#D4F26A", 0.35);
  box.setPadding(S.s + 2, S.m, S.s + 2, S.m);
  box.size = new Size(inner, 0);
  text(box, l.title, 14, C.white, "heavy", 1);
  box.addSpacer(2);
  text(box, l.body, 12, C.dim, "semibold", 2);
  w.addSpacer();

  // footer
  const f = row(w);
  text(f, `Gym: is hafte ${d.gymDaysThisWeek}/${d.gymPerWeek}`, 11, C.dim, "semibold");
  f.addSpacer();
  const when = d.fetchedAt ? new Date(d.fetchedAt) : new Date();
  const df = new DateFormatter();
  df.dateFormat = "h:mm a";
  text(f, `${d.stale ? "offline · " : ""}${df.string(when)}`, 11, C.faint, "semibold");
  return w;
}

function medium(d) {
  const n = d.narkanda;
  const ms = n.milestone;
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.l, S.l, S.l, S.l);
  const inner = widgetWidth() - 2 * S.l;
  const top = row(w);
  const l = top.addStack();
  l.layoutVertically();
  text(l, "NARKANDA", 11, C.lime, "bold");
  const big = l.addStack();
  big.bottomAlignContent();
  text(big, daysLeft(), 34, C.white, "heavy");
  big.addSpacer(S.xs);
  text(big, "din", 13, C.dim, "bold");
  top.addSpacer();
  top.addImage(mountain(130, 64, n.finalPct)).imageSize = new Size(130, 64);
  w.addSpacer(S.s);
  track(w, `JULY · ${ms.kg} KG`, ms.done ? "Ho gaya ✓" : `${ms.kgLeft} kg`, `${gymLine(d).label} · ${n.kgLost} kg gaye`, ms.pct, inner);
  return w;
}

function small(d) {
  const n = d.narkanda;
  const w = new ListWidget();
  backdrop(w);
  w.setPadding(S.m, S.m, S.m, S.m);
  text(w, "NARKANDA", 11, C.lime, "bold");
  const big = w.addStack();
  big.bottomAlignContent();
  text(big, daysLeft(), 34, C.white, "heavy");
  big.addSpacer(S.xs);
  text(big, "din", 12, C.dim, "bold");
  w.addSpacer(S.xs);
  text(w, `110 tak ${n.milestone.kgLeft} kg`, 12, C.white, "bold");
  text(w, gymLine(d).label, 11, gymLine(d).color, "semibold");
  w.addSpacer();
  const inner = 120;
  w.addImage(bar(n.milestone.pct, inner, 5, C.lime)).imageSize = new Size(inner, 5);
  return w;
}

function lockRect(d) {
  const n = d.narkanda;
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  const a = row(w);
  sym(a, "mountain.2.fill", 12, C.white);
  a.addSpacer(4);
  text(a, `Narkanda ${daysLeft()} din`, 14, C.white, "bold");
  a.addSpacer();
  const b = row(w);
  text(b, `110 tak ${n.milestone.kgLeft} kg · 80 tak ${n.kgLeftFinal}`, 12, C.white, "semibold");
  b.addSpacer();
  const c = row(w);
  text(c, gymLine(d).label, 11, C.dim, "semibold");
  c.addSpacer();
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
  const d = { protein: 0, proteinTarget: 160, water: 0, waterTarget: 4, steps: 0, gymPerWeek: 3, gymDaysThisWeek: 0, ...raw };
  const w =
    family === "large" || family === "extraLarge" ? large(d)
    : family === "small" ? small(d)
    : family === "accessoryRectangular" ? lockRect(d)
    : family === "accessoryInline" ? lockInline(d)
    : family === "accessoryCircular" ? lockCircle(d)
    : medium(d);
  w.url = `${APP}/?go=narkanda`;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000); // a request: iOS decides the real timing
  return w;
}

if (config.runsInWidget) {
  Script.setWidget(await build(config.widgetFamily || "large"));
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
