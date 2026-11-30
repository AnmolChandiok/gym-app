import "server-only";
import webpush from "web-push";
import { listPush, logSent, removePush } from "./db";
import { todayIST } from "./dates";

const pub = process.env.VAPID_PUBLIC_KEY;
const priv = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT || "mailto:gym-app@example.invalid";

export const pushConfigured = Boolean(pub && priv);
export const vapidPublicKey = pub ?? "";

if (pushConfigured) webpush.setVapidDetails(subject, pub!, priv!);

/** Send one notification to every saved phone. Drops phones that have unsubscribed. */
export async function sendToAll(r: { title: string; body: string; url: string; tag?: string }) {
  if (!pushConfigured) return { sent: 0, failed: 0, error: "VAPID keys not set" };
  const res = await deliver(r);
  // Keep a record for the notifications dashboard (never blocks sending).
  await logSent({ at: new Date().toISOString(), date: todayIST(), slot: r.tag ?? "other", title: r.title, body: r.body, sent: res.sent, failed: res.failed }).catch(() => {});
  return res;
}

async function deliver(r: { title: string; body: string; url: string; tag?: string }) {
  const subs = await listPush();
  let sent = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify({ title: r.title, body: r.body, url: r.url, tag: r.tag }),
          { TTL: 60 * 60 * 3, urgency: "normal" },
        );
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await removePush(sub.endpoint);
      }
    }),
  );
  return { sent, failed, phones: subs.length };
}
