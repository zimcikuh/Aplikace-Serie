/* Série – service worker. Každá verze appky má vlastní paměť; nová verze čeká, až uživatel klepne na Aktualizovat. */
const V = "serie-2.2.1-56d2f47d";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })));
    /* přechod ze staré verze (bez tlačítka Aktualizovat): převezmi hned */
    if (await caches.has("cviceni-v1")) self.skipWaiting();
  })());
});
self.addEventListener("message", (e) => { if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  /* verze a nastavení vždy čerstvé z internetu */
  if (/\/(version|config)\.json$/.test(u.pathname)) return;
  if (e.request.mode === "navigate" && !/\/[^\/]+\.html$/.test(u.pathname.replace(/\/index\.html$/, "/"))) {
    e.respondWith(caches.open(V).then((c) => c.match("./index.html")).then((hit) => hit || fetch(e.request)));
    return;
  }
  e.respondWith(caches.open(V).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
  /* ostatní stránky (např. soukromi.html) jdou z internetu */
});
