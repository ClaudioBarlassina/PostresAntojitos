const CACHE_NAME = "postres-antojitos-v5";
const APP_SHELL = [
  "./",
  "./index.html",
  "./admin.html",
  "./admin.css",
  "./admin.js",
  "./styles.css",
  "./app.js",
  "./catalog-defaults.js",
  "./firebase-config.js",
  "./firebase-client.js",
  "./manifest.json",
  "./icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/oreo.jpg",
  "./assets/tiramisu.jpg",
  "./assets/chocotorta.jpg",
  "./assets/frutilla.jpg",
  "./assets/durazno.jpg",
  "./assets/choco-oreo.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((cacheName) => cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;
  if (requestUrl.pathname.startsWith("/api/")) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request).catch(() => {
        if (event.request.mode === "navigate") {
          return caches.match("./index.html");
        }
        return Response.error();
      });
    }),
  );
});
