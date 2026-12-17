/** The few lines pasted into Scriptable. They fetch the real widget from the app every run (so
 *  fixes arrive by themselves) and keep the last copy for when there's no signal. */
export function widgetLoader(origin: string, file = "gym-widget.js", name = "Gym") {
  return `// ${name} widget for Scriptable. Paste this, name it "${name}", tap ▶ once.
// It always runs the latest widget from your app, and keeps a copy for offline.
const SRC = "${origin}/widget/${file}";
const fm = FileManager.local();
const saved = fm.joinPath(fm.documentsDirectory(), "${file.replace(".js", "")}-latest.js");
let code = null;
try {
  const r = new Request(SRC + "?t=" + Date.now());
  r.timeoutInterval = 10;
  const s = await r.loadString();
  if (r.response.statusCode === 200 && s.includes("ListWidget")) {
    code = s;
    fm.writeString(saved, s);
  }
} catch (e) {}
if (!code && fm.fileExists(saved)) code = fm.readString(saved);
if (code) {
  await new (Object.getPrototypeOf(async function () {}).constructor)(code)();
} else {
  const w = new ListWidget();
  w.addText("${name}: can't download the widget yet. Connect to the internet and tap ▶ again.");
  Script.setWidget(w);
  Script.complete();
}
`;
}
