import { authorized } from "@/lib/auth";
import { getHome, homeView, loadState, setHome } from "@/lib/db";
import { pick } from "@/lib/notify";
import { nextMilestone, streakDays } from "@/lib/focus";

export const dynamic = "force-dynamic";

const text = (s: string, status = 200) => new Response(s, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * Called by an iPhone Shortcuts automation every time you open a chosen app (Instagram, YouTube,
 * Safari…). Returns one short reminder as plain text while you're at home, or nothing, so the
 * Shortcut only shows a pop-up when it should:
 *   Get Contents of URL → If (Contents) has any value → Show Notification (Contents)
 * ?test=1 always returns a message (for checking the Shortcut).
 */
export async function GET(req: Request) {
  if (!authorized(req, { link: true })) return text("", 401);
  const url = new URL(req.url);
  const test = url.searchParams.get("test") === "1";
  const [s, h] = await Promise.all([loadState(), getHome()]);
  const st = s.settings;
  const now = Date.now();
  if (!test) {
    // Remember the shortcut is connected (shown as ✓ in Focus → setup).
    if (!h.lastNudgeCallAt || now - h.lastNudgeCallAt > 60_000) {
      h.lastNudgeCallAt = now;
      await setHome({ ...h });
    }
    if (!st.focusOn || !st.focusNudges) return text("");
    if (!homeView(h, now).atHome) return text("");
    if (st.focusNudgeAfterOnly) {
      const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
      if (t < st.focusFrom && t >= "04:00") return text("");
    }
    if (h.lastNudgeAt && now - h.lastNudgeAt < Math.max(1, st.focusNudgeGap) * 60_000) return text("");
  }
  const days = streakDays(s.focus);
  const m = nextMilestone(days);
  const n = (h.nudgeN ?? 0) + 1;
  const msg = pick("focusNudge", n, {
    name: st.name || "champ",
    streak: days,
    best: Math.max(s.focus?.best ?? 0, days),
    urges: s.focus?.urges ?? 0,
    next: m.next,
    toNext: m.toNext,
    reasons: s.focus?.reasons || null,
  });
  if (!msg) return text("");
  if (!test) await setHome({ ...h, lastNudgeAt: now, nudgeN: n });
  const t = msg.title.trim();
  return text(`${t}${/[.!?…]$/.test(t) ? " " : " — "}${msg.body}`);
}
