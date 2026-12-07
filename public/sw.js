// Service worker: shows reminder notifications and opens the app when one is tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Gym", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Gym", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag,
      // A "live" update (same tag): replace the old one quietly instead of stacking.
      renotify: !!data.renotify,
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  // Coach tips link to the YouTube video they came from.
  if (url.origin !== self.location.origin) {
    event.waitUntil(self.clients.openWindow(url.href));
    return;
  }
  const go = url.searchParams.get("go");
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const c = list.find((x) => "focus" in x);
      if (c) {
        // The app is already open: tell it where to go instead of navigating.
        if (go) c.postMessage({ type: "go", go });
        return c.focus();
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
