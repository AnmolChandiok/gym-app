import "server-only";

/**
 * Alerts through the Bark iPhone app (free, App Store), so they can ring with his own sound.
 * Web-app notifications on iPhone can't use a custom sound; Bark's can.
 *
 * Vercel environment variables (set by Anmol himself, never in code or chat):
 *   BARK_KEY     the device key from the Bark app (required to turn this on)
 *   BARK_SOUND   the name of the sound to play, e.g. "narkanda" for an imported narkanda.caf (optional)
 *   BARK_LEVEL   active | timeSensitive (default) | passive
 *   BARK_SERVER  only if he runs his own Bark server (default https://api.day.app)
 * Docs: https://bark.day.app/#/en-us/params
 */
const key = () => process.env.BARK_KEY?.trim() || "";
export const barkConfigured = () => Boolean(key());

const appUrl = () => {
  const host = process.env.APP_HOST || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return host ? `https://${host}` : "https://gym-app-bay-zeta.vercel.app";
};

export async function sendBark(r: { title: string; body: string; url: string; tag?: string }): Promise<boolean> {
  const k = key();
  if (!k) return false;
  const server = (process.env.BARK_SERVER || "https://api.day.app").replace(/\/$/, "");
  const level = ["active", "timeSensitive", "passive"].includes(process.env.BARK_LEVEL || "") ? process.env.BARK_LEVEL : "timeSensitive";
  const base = appUrl();
  const payload: Record<string, unknown> = {
    device_key: k,
    title: r.title,
    body: r.body,
    group: "Gym",
    level,
    url: r.url.startsWith("http") ? r.url : `${base}${r.url.startsWith("/") ? "" : "/"}${r.url}`,
    icon: `${base}/icon-192.png`,
  };
  if (process.env.BARK_SOUND?.trim()) payload.sound = process.env.BARK_SOUND.trim();
  try {
    const res = await fetch(`${server}/push`, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    const j = (await res.json().catch(() => null)) as { code?: number } | null;
    return res.ok && (j?.code ?? 200) === 200;
  } catch {
    return false;
  }
}
