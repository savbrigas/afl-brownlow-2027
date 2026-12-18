/* 2027 AFL Brownlow Predictor — App-Shell Cache + Web Push Service Worker */

const IS_ARCADE_HOST = String(self.location.hostname || "")
  .toLowerCase()
  .includes("arcade");
const CACHE_VERSION = IS_ARCADE_HOST ? "arcade-shell-v3" : "brownlow-shell-v3";
const PRECACHE_URLS = IS_ARCADE_HOST
  ? [
      "/manifest-arcade.json?v=2",
      "/arcade-icon-192.png?v=2",
      "/arcade-icon-512.png?v=2",
      "/arcade-apple-touch-icon.png?v=2",
      "/arcade-favicon-32.png?v=2",
    ]
  : [
      "/manifest.json",
      "/logo.png",
      "/icon-192.png",
      "/icon-512.png",
      "/apple-touch-icon.png",
      "/favicon-32.png",
    ];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_VERSION)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Never intercept cross-origin APIs (Supabase, AFL, etc.) or Vercel /api/*
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Navigation requests: Network-first so deploys arrive immediately, cached shell fallback offline
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put("/", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("/") || caches.match(request))
    );
    return;
  }

  // Immutable hashed Vite assets (/assets/*): Cache-first
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches
                .open(CACHE_VERSION)
                .then((c) => c.put(request, copy))
                .catch(() => {});
            }
            return res;
          })
      )
    );
    return;
  }

  // Static images/icons/manifest: Stale-while-revalidate
  if (
    /\.(png|svg|ico|webp|jpg|jpeg|json)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const net = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches
                .open(CACHE_VERSION)
                .then((c) => c.put(request, copy))
                .catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "2027 AFL Brownlow Predictor",
    body: "New Brownlow update available.",
    url: "/",
    tag: "brownlow-update",
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: payload.tag || "brownlow-update",
      renotify: true,
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientsList) => {
        for (const client of clientsList) {
          if (client.url.includes(self.location.origin) && "focus" in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
