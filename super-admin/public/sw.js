const CACHE_PREFIX = "fitboat-admin-shell-";
const CACHE_NAME = "fitboat-admin-shell-v1";
const OFFLINE_URL = "/offline";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/fitboat-admin-192.png",
  "/icons/fitboat-admin-512.png",
];

function sameOriginPath(value) {
  try {
    const url = new URL(typeof value === "string" ? value : "/", self.location.origin);
    return url.origin === self.location.origin
      ? `${url.pathname}${url.search}${url.hash}`
      : "/";
  } catch (error) {
    console.warn("FitBoat Admin ignored an invalid notification destination.", error);
    return "/";
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const results = await Promise.allSettled(
        PRECACHE_URLS.map((url) => cache.add(new Request(url, { cache: "reload" })))
      );
      results.forEach((result, index) => {
        if (result.status === "rejected") {
          console.warn("FitBoat Admin could not precache", PRECACHE_URLS[index], result.reason);
        }
      });
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    request.headers.has("authorization")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async (error) => {
        console.info("FitBoat Admin navigation failed; showing the static offline screen.", error);
        if (url.pathname !== OFFLINE_URL) {
          return Response.redirect(new URL(OFFLINE_URL, self.location.origin), 302);
        }
        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match(OFFLINE_URL)) ??
          new Response("FitBoat Admin is offline. Reconnect and try again.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      })
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest";
  if (!isStaticAsset) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
      }
      return response;
    })()
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch (error) {
    console.warn("FitBoat Admin ignored a malformed push payload.", error);
    return;
  }
  if (!payload || typeof payload !== "object") {
    console.warn("FitBoat Admin ignored a push payload that was not an object.");
    return;
  }

  const title = typeof payload.title === "string" ? payload.title : "FitBoat Admin alert";
  const body = typeof payload.body === "string" ? payload.body : "You have a new platform notification.";
  const targetUrl = sameOriginPath(payload.url);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/fitboat-admin-192.png",
      badge: "/icons/fitboat-admin-192.png",
      data: { url: targetUrl },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(sameOriginPath(event.notification.data?.url), self.location.origin).href;

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        if (new URL(client.url).origin === self.location.origin) {
          await client.navigate(targetUrl);
          await client.focus();
          return;
        }
      }
      await self.clients.openWindow(targetUrl);
    })()
  );
});
