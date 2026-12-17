const CACHE_NAME = "postres-antojitos-v9";
const APP_SHELL = [
  "./",
  "./index.html",
  "./admin.html",
  "./admin",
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
    fetch(event.request, { cache: "no-cache" })
      .then(async (response) => {
        if (response.ok) {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(event.request, response.clone());
          } catch (error) {
            console.error("No se pudo actualizar la caché de la app:", error);
          }
        }
        return response;
      })
      .catch(async (error) => {
        console.warn("No hay conexión; se intentará usar la copia guardada.", error);
        const cachedResponse = await caches.match(event.request);
        if (cachedResponse) return cachedResponse;
        if (event.request.mode === "navigate") {
          if (requestUrl.pathname === "/admin") {
            return caches.match("./admin.html");
          }
          return caches.match("./index.html");
        }
        return Response.error();
      }),
  );
});
