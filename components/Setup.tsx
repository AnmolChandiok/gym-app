"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";
import { Section, Tile } from "./ui";
import { widgetLoader } from "@/lib/widget-loader";

/** Phase 2 setup: Scriptable widgets and iPhone Shortcuts automations, with copy buttons. */
export function SetupSection({ onNotice, appKey }: { onNotice: (m: string) => void; appKey: string }) {
  const [script, setScript] = useState("");
  const [full, setFull] = useState(false);
  const [open, setOpen] = useState<"widget" | "narkanda" | "more" | "gate" | "loud" | "bark" | "cult" | "health" | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  // Fetch the script ahead of time: iPhone only allows copying inside the tap itself.
  useEffect(() => {
    fetch("/widget/gym-widget.js")
      .then((r) => (r.ok ? r.text() : ""))
      .then(setScript)
      .catch(() => {});
  }, []);

  const copy = (value: string, what: string) => {
    if (!value) return onNotice("Still loading — try again in a second.");
    navigator.clipboard
      .writeText(value)
      .then(() => onNotice(`Copied ${what}`))
      .catch(() => onNotice("Couldn't copy. Long-press the text to copy it instead."));
  };

  const Copy = ({ value, what, label }: { value: string; what: string; label?: string }) => (
    <button className="copy-row" onClick={() => copy(value, what)}>
      <code>{label ?? value}</code>
      <span className="text-btn small-btn">Copy</span>
    </button>
  );

  const Head = ({ id, icon, tint, title, sub }: { id: "widget" | "narkanda" | "more" | "gate" | "loud" | "bark" | "cult" | "health"; icon: Parameters<typeof Tile>[0]["icon"]; tint: string; title: string; sub: string }) => (
    <button className="row" onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id}>
      <Tile icon={icon} tint={tint} size={34} />
      <div className="grow">
        <div>{title}</div>
        <div className="secondary small">{sub}</div>
      </div>
      <Icon name="chevron" size={16} className={`chev ${open === id ? "rot" : ""}`} />
    </button>
  );

  return (
    <Section title="Widgets & automations" footer="One-time setup on your iPhone. Your password never goes into a script or shortcut text you share; it's stored in Keychain or in the shortcut's header.">
      <Head id="widget" icon="chart" tint="--green" title="Home & Lock Screen widgets" sub="Last gym, next session, protein, kg to go" />
      {open === "widget" && (
        <div className="setup-steps">
          <ol>
            <li>
              Install <b>Scriptable</b> (free) from the App Store.
            </li>
            <li>
              Copy the widget script (15 lines; it always runs the latest version of the widget):
              <button className="btn-tinted wide-btn" onClick={() => copy(widgetLoader(origin), "the widget script")}>
                Copy widget script
              </button>
              <button className="text-btn small-btn" onClick={() => setFull(!full)}>
                {full ? "Hide" : "Prefer the full script (no auto-updates)?"}
              </button>
              {full && (
                <button className="btn-tinted wide-btn" onClick={() => copy(script, "the full widget script")}>
                  Copy full script
                </button>
              )}
            </li>
            <li>
              In Scriptable tap <b>+</b>, paste, and name it <b>Gym</b> (tap the title at the top to rename). Tap <b>▶</b>, enter your app password once, then pick <b>Preview medium</b> to check it.
            </li>
            <li>
              Long-press the Home Screen → <b>+</b> → <b>Scriptable</b> → pick a size → <b>Add</b>. Long-press it → <b>Edit Widget</b> → Script: <b>Gym</b>.
            </li>
            <li>
              Lock Screen: long-press it → <b>Customise</b> → add <b>Scriptable</b> → Script: <b>Gym</b>.
            </li>
            <li>
              Small widget: in <b>Edit Widget</b> set <b>Parameter</b> to <b>gym</b>, <b>food</b> or <b>focus</b> to choose what it shows. Medium and Large have buttons (+0.5 L, Whey, Eggs, Check in, Mind control): tap one, Scriptable opens for a second, logs it and closes.
            </li>
          </ol>
        </div>
      )}

      <Head id="narkanda" icon="chart" tint="--teal" title="Narkanda widget (Large)" sub="Countdown to 17 Dec 2027, 110 kg by July, today, AI line" />
      {open === "narkanda" && (
        <div className="setup-steps">
          <ol>
            <li>
              Copy the Narkanda widget script (it always runs the latest version):
              <button className="btn-tinted wide-btn" onClick={() => copy(widgetLoader(origin, "narkanda-widget.js", "Narkanda"), "the Narkanda widget script")}>
                Copy Narkanda widget script
              </button>
            </li>
            <li>
              In Scriptable tap <b>+</b>, paste, and name it <b>Narkanda</b>. Tap <b>▶</b> → <b>Preview large</b>. It uses the same password as the Gym widget.
            </li>
            <li>
              Long-press the Home Screen → <b>+</b> → <b>Scriptable</b> → swipe to <b>Large</b> → <b>Add</b>. Long-press it → <b>Edit Widget</b> → Script: <b>Narkanda</b>.
            </li>
            <li>
              Lock Screen too: <b>Customise</b> → add <b>Scriptable</b> (the wide one) → Script: <b>Narkanda</b>.
            </li>
          </ol>
          <p className="secondary small">Large is the biggest widget iPhone allows; there&apos;s no full-screen widget. iOS refreshes it about every 15–30 minutes.</p>
        </div>
      )}

      <Head id="more" icon="chart" tint="--red" title="Countdown, Control and Quotes widgets" sub="Live countdown · opens and lock · your lines · every size, Lock Screen too" />
      {open === "more" && (
        <div className="setup-steps">
          <ol>
            <li>
              Copy a script (each always runs the latest version):
              <button className="btn-tinted wide-btn" onClick={() => copy(widgetLoader(origin, "countdown-widget.js", "Countdown"), "the Countdown widget script")}>
                Copy Countdown widget
              </button>
              <button className="btn-tinted wide-btn" onClick={() => copy(widgetLoader(origin, "control-widget.js", "Control"), "the Control widget script")}>
                Copy Control widget
              </button>
              <button className="btn-tinted wide-btn" onClick={() => copy(widgetLoader(origin, "quotes-widget.js", "Quotes"), "the Quotes widget script")}>
                Copy Quotes widget
              </button>
            </li>
            <li>
              In Scriptable tap <b>+</b>, paste, and name it <b>Countdown</b>, <b>Control</b> or <b>Quotes</b>. Tap <b>▶</b> once. Control and Quotes use the same password as the Gym widget.
            </li>
            <li>
              Long-press the Home Screen → <b>+</b> → <b>Scriptable</b> → pick any size → <b>Add</b>. Long-press it → <b>Edit Widget</b> → Script: the one you named.
            </li>
            <li>
              Lock Screen: <b>Customise</b> → add <b>Scriptable</b> (round or wide) → Script: Countdown, Control or Quotes.
            </li>
          </ol>
          <p className="secondary small">Control counts Instagram and YouTube opens from the gym gate automations below, so set those up first. No iPhone app can read how long you watched Reels or Shorts; a Screen Time limit on Instagram is the closest switch.</p>
        </div>
      )}

      <Head id="gate" icon="bolt" tint="--red" title="Gym gate: Instagram and YouTube locked till gym" sub="Gym day: Instagram bounces you here till you check in · 11 PM–5 AM always" />
      {open === "gate" && (
        <div className="setup-steps">
          <p className="secondary small">
            On a gym day, every time you open Instagram (or any app you pick) before checking in, your iPhone throws you back to this app. It opens again the moment you check in at the gym. From 11 PM to 5 AM it stays locked every night. Set it up once, about 3 minutes.
          </p>
          <ol>
            <li>
              Copy the Instagram gate link (it also counts each time you open Instagram):
              <button className="btn-tinted wide-btn" onClick={() => copy(`${origin}/api/gate?app=instagram`, "the Instagram gate link")}>
                Copy Instagram gate link
              </button>
            </li>
            <li>
              Open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>App</b>. Tap <b>Choose</b>, pick <b>Instagram</b>, keep <b>Is Opened</b>, and set <b>Run Immediately</b>. Turn off <b>Notify When Run</b>. Tap <b>Next</b> → <b>New Blank Automation</b>.
            </li>
            <li>
              Add <b>Get Contents of URL</b>. Paste the gate link. Tap the arrow next to it → <b>Headers</b> → <b>Add new header</b>: key <b>x-app-key</b>, value <b>your app password</b> (the same one the widgets use).
            </li>
            <li>
              Add <b>If</b>: <b>Contents of URL</b> → <b>contains</b> → type <b>LOCK</b>.
            </li>
            <li>
              Inside the If, add <b>Speak Text</b> with <b>Contents of URL</b> (your phone says it out loud), then <b>Open URLs</b> and paste this:
              <button className="btn-tinted wide-btn" onClick={() => copy(`${origin}/?go=narkanda`, "the app link")}>
                Copy app link
              </button>
            </li>
            <li>
              Tap <b>Done</b>. Test it: open Instagram. On a gym day before check-in you land back here with the message.
            </li>
            <li>
              YouTube: long-press the automation → <b>Duplicate</b>, change the app to <b>YouTube</b>, and paste this link in Get Contents of URL instead:
              <button className="btn-tinted wide-btn" onClick={() => copy(`${origin}/api/gate?app=youtube`, "the YouTube gate link")}>
                Copy YouTube gate link
              </button>
            </li>
          </ol>
          <p className="secondary small">
            It unlocks by itself when you check in (Auto check-in at Cult below, or the Check in button). You can switch it off in Shortcuts, so it works only as long as you keep it on: that part stays yours.
          </p>
        </div>
      )}

      <Head id="loud" icon="bell" tint="--orange" title="Loud alerts: your phone speaks" sub="Spoken line + pop-up at 7 AM, 6:45 PM, 9:30 PM · not a normal notification" />
      {open === "loud" && (
        <div className="setup-steps">
          <p className="secondary small">Your iPhone reads the day out loud and shows a pop-up you have to tap away. The line changes with what you've done: gym pending, 6 PM hunger, kitchen closed.</p>
          <ol>
            <li>
              Copy the nudge link:
              <button className="btn-tinted wide-btn" onClick={() => copy(`${origin}/api/nudge`, "the nudge link")}>
                Copy nudge link
              </button>
            </li>
            <li>
              <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Time of Day</b> → <b>7:00 AM</b>, <b>Daily</b>, <b>Run Immediately</b> → <b>Next</b> → <b>New Blank Automation</b>.
            </li>
            <li>
              Add <b>Get Contents of URL</b>, paste the link, and add the header <b>x-app-key</b> = your app password (same as the gym gate).
            </li>
            <li>
              Add <b>Speak Text</b> with <b>Contents of URL</b>, then <b>Show Alert</b> with <b>Contents of URL</b>. Tap <b>Done</b>.
            </li>
            <li>
              Long-press the automation → <b>Duplicate</b> twice, and change the times to <b>6:45 PM</b> and <b>9:30 PM</b>.
            </li>
          </ol>
          <p className="secondary small">Keep your volume up so you hear it. Test it once by tapping the automation's play button.</p>
        </div>
      )}

      <Head id="bark" icon="bell" tint="--red" title="Your own alert sound (Bark)" sub="All gym alerts arrive through Bark, with the sound you pick" />
      {open === "bark" && (
        <div className="setup-steps">
          <ol>
            <li>
              In <b>Bark</b>, allow notifications. On its home screen, copy your <b>key</b>: the part of the test link right after <b>api.day.app/</b>. Keep it private: anyone with it can send alerts to your phone.
            </li>
            <li>
              Your sound: Bark → <b>Sounds</b> → <b>Upload sound</b>. It has to be a <b>.caf</b> file, <b>30 seconds or less</b>. The file name without .caf is its name (for example narkanda.caf → <b>narkanda</b>).
            </li>
            <li>
              Open <b>vercel.com</b> → <b>gym-app</b> → <b>Settings</b> → <b>Environment Variables</b>. Add <b>BARK_KEY</b> = your key, and <b>BARK_SOUND</b> = your sound&apos;s name. Tick Production, save.
            </li>
            <li>
              Vercel → <b>Deployments</b> → the top one → <b>⋯</b> → <b>Redeploy</b>, so the app picks up the keys.
            </li>
            <li>
              <button
                className="btn-tinted wide-btn"
                onClick={() =>
                  fetch("/api/push/bark-test", { method: "POST", headers: { "x-app-key": appKey } })
                    .then((r) => r.json())
                    .then((j) => onNotice(j.ok ? `Test sent with ${j.sound}` : j.error || "Bark didn't take it. Check the key."))
                    .catch(() => onNotice("Couldn't reach the app"))
                }
              >
                Send a test alert
              </button>
            </li>
          </ol>
          <p className="secondary small">Once Bark is set, every gym alert goes through it. If Bark ever fails, the app falls back to its normal notification.</p>
        </div>
      )}

      <Head id="cult" icon="location" tint="--orange" title="Auto check-in at Cult" sub="Works with the app closed · 15 min logs the day" />
      {open === "cult" && (
        <div className="setup-steps">
          <ol>
            <li>
              Shortcuts → <b>Automation</b> → <b>+</b> → <b>Arrive</b>. Location: search <b>Cult Rajouri Garden</b> (or J4W8+CR, Delhi). Choose <b>Run Immediately</b> → Next.
            </li>
            <li>
              <b>New Blank Automation</b> → add <b>Get Contents of URL</b>. URL:
              <Copy value={`${origin}/api/presence`} what="the URL" />
            </li>
            <li>
              Tap <b>▸</b> on the action. Method <b>POST</b>. Headers: add <code>x-app-key</code> = your app password. Request Body <b>JSON</b>: add Text field <code>event</code> = <code>arrive</code>.
            </li>
            <li>
              Make a second automation the same way with <b>Leave</b> and <code>event</code> = <code>leave</code>.
            </li>
          </ol>
          <p className="secondary small">
            A stay of 15+ minutes logs the gym day and sends &ldquo;+1 gym day&rdquo;. Short visits don&apos;t count.
          </p>
        </div>
      )}

      <Head id="health" icon="walk" tint="--teal" title="Steps & sleep from Health" sub="Sent every night at 10:15 PM" />
      {open === "health" && (
        <div className="setup-steps">
          <ol>
            <li>
              Shortcuts → <b>Automation</b> → <b>+</b> → <b>Time of Day</b> → <b>10:15 PM</b>, Daily, <b>Run Immediately</b>.
            </li>
            <li>
              Add <b>Find Health Samples</b>: Type <b>Steps</b>, Start Date <b>is today</b>. Then <b>Calculate Statistics</b>: <b>Sum</b>.
            </li>
            <li>
              Add <b>Get Contents of URL</b>:
              <Copy value={`${origin}/api/health`} what="the URL" />
              Method <b>POST</b>, header <code>x-app-key</code> = your password, Request Body <b>JSON</b>: Number field <code>steps</code> = <b>Statistics</b>.
            </li>
            <li>
              Optional sleep: add <b>Find Health Samples</b> (Type <b>Sleep</b>, Value <b>Asleep</b>, Start Date in the last <b>1 day</b>), <b>Get Details of Health Sample</b> → <b>Duration</b>, <b>Calculate Statistics</b> → Sum, divide by 3600 with <b>Calculate</b>, and add it as Number field <code>sleepHours</code>.
            </li>
          </ol>
          <p className="secondary small">Your &ldquo;8,000 steps&rdquo; and sleep items then tick themselves off.</p>
        </div>
      )}
    </Section>
  );
}
