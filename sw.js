/* Zero MT — service worker (PWA offline shell) */
const CACHE = "zeromt-v26";
const SHELL = [
  "index.html",
  "login.html",
  "register.html",
  "reset.html",
  "tts.html",
  "download.html",
  "about.html",
  "admin.html",
  "css/custom.css?v=26",
  "config.js",
  "js/app.js?v=26",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/favicon-32.png",
  "icons/logo-mark.png",
  "icons/logo-full.png",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET") return; // never cache API/TTS POSTs
  if (url.origin !== self.location.origin) return; // CDN (Pico/fonts) -> network
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/tts")) return;

  const accept = req.headers.get("accept") || "";
  const isDoc = req.mode === "navigate" || accept.includes("text/html");

  if (isDoc) {
    // network-first so deployed updates show immediately; cache is offline fallback
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((r) => r || caches.match("index.html").then((r2) => r2 || Response.error()))
        )
    );
    return;
  }

  // cache-first for static assets
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
    )
  );
});
