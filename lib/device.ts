"use client";

/** Phone features: location (gym check-in) and push notifications (reminders). */

export type Perm = "granted" | "denied" | "prompt" | "unsupported";

// ---------- Location ----------

export async function locationPermission(): Promise<Perm> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return "unsupported";
  try {
    const r = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    if (r) return r.state as Perm;
  } catch {
    // Safari before 16 has no permissions.query for geolocation.
  }
  return "prompt";
}

export function currentPosition(timeoutMs = 12000): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: timeoutMs,
      maximumAge: 60_000,
    });
  });
}

/** Distance in metres between two lat/lng points (haversine). */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1);
  const dLng = toR(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function locationError(e: unknown): string {
  const code = (e as GeolocationPositionError)?.code;
  if (code === 1)
    return "Location is off for this app. On iPhone: Settings → Privacy & Security → Location Services → Safari Websites → While Using.";
  if (code === 3) return "Couldn't get a GPS fix in time. Step near a window or outside and try again.";
  if ((e as Error)?.message === "unsupported") return "This browser can't share location.";
  return "Couldn't get your location. Try again.";
}

// ---------- Notifications ----------

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function notificationPermission(): Perm {
  if (!pushSupported()) return "unsupported";
  const p = Notification.permission;
  return p === "default" ? "prompt" : (p as Perm);
}

export async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Must be called from a tap (iOS requires a user gesture for the permission prompt). */
export async function enablePush(appKey: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!pushSupported()) {
    return isIOS() && !isStandalone()
      ? { ok: false, reason: "On iPhone, reminders only work from the Home Screen app. Tap Share → Add to Home Screen, open it from there, then turn reminders on." }
      : { ok: false, reason: "This browser doesn't support notifications." };
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    return {
      ok: false,
      reason: "Notifications are blocked. On iPhone: Settings → Notifications → Gym → Allow Notifications, then try again.",
    };
  }
  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  const keyRes = await fetch("/api/push/key");
  const { publicKey } = await keyRes.json();
  if (!publicKey) return { ok: false, reason: "Reminders aren't set up on the server yet (missing VAPID keys)." };
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
  }
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json", "x-app-key": appKey },
    body: JSON.stringify({ subscription: sub.toJSON(), device: deviceId() }),
  });
  if (!res.ok) return { ok: false, reason: "Couldn't save this phone for reminders. Check your connection and try again." };
  return { ok: true };
}

export async function disablePush(appKey: string) {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "content-type": "application/json", "x-app-key": appKey },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
}

export async function hasPushSubscription(): Promise<boolean> {
  if (!pushSupported()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

/** A random id for this browser, so turning reminders on again replaces this device's old entry. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem("gym-device-id");
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).toLowerCase();
      localStorage.setItem("gym-device-id", id);
    }
    return id;
  } catch {
    return "";
  }
}
