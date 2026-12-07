const CACHE = "snn-screen-studio-v3";
const FILES = [
  "./display.html",
  "./studio-model.js",
  "./studio-render.js",
  "./studio-scenes.css",
  "./display.css",
  "./display.js",
  "./studio-trust.js",
  "./studio-integrity.js",
  "./assets/fonts/archivo-var.woff2",
  "./assets/point-lookout.webp",
  "./assets/amity-jetty.webp",
  "./assets/practice-beach-volleyball.webp",
  "./assets/island-artists-workshop.webp",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("snn-screen-studio-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    url.origin !== location.origin ||
    request.method !== "GET" ||
    request.headers.has("Range") ||
    url.pathname.startsWith("/api/")
  )
    return;
  const isDisplay =
    url.pathname === "/display" || url.pathname === "/display.html";
  const known =
    isDisplay ||
    FILES.some(
      (file) => new URL(file, location.href).pathname === url.pathname,
    ) ||
    url.pathname.startsWith("/media/");
  if (!known) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (
          response.ok &&
          response.status === 200 &&
          (!url.pathname.startsWith("/media/") ||
            response.headers.get("Cache-Control")?.startsWith("public"))
        )
          await cache.put(request, response.clone());
        return response;
      } catch {
        const cached = await cache.match(
          isDisplay ? new URL("./display.html", location.href).href : request,
          { ignoreSearch: true },
        );
        return cached
          ? new Response(cached.body, {
              status: cached.status,
              headers: cached.headers,
            })
          : new Response("Offline content unavailable", { status: 503 });
      }
    })(),
  );
});
