/* Série – service worker. Každá verze appky má vlastní paměť; nová verze čeká, až uživatel klepne na Aktualizovat. */
const V = "serie-2.8-87362a8c";
const PC = "serie-pauza";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./badge-96.png"];
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })));
    /* přechod ze staré verze (bez tlačítka Aktualizovat): převezmi hned */
    if (await caches.has("cviceni-v1")) self.skipWaiting();
  })());
});
self.addEventListener("message", (e) => {
  if (!e.data) return;
  if (e.data.type === "SKIP_WAITING") self.skipWaiting();
  if (e.data.type === "PAUZA") e.waitUntil(pauza().then((p) => (p && !p.off ? ukaz(p) : null)));
  /* appka jde do pozadí: konec pauzy pohlídám sám, dokud mě telefon neuspí */
  if (e.data.type === "HLIDEJ") e.waitUntil((async () => {
    let p = await pauza(); if (!p || p.off) return;
    const tok = p.tok, w = p.end - Date.now(); if (w < 0 || w > 280000) return;
    await spi(w + 300); p = await pauza(); if (p && !p.off && p.tok === tok) await ukaz(p);
  })());
});
/* ---------- konec pauzy ---------- */
const spi = (ms) => new Promise((r) => setTimeout(r, ms));
async function pauza() { try { const r = await (await caches.open(PC)).match("./__pauza"); return r ? await r.json() : null; } catch (e) { return null; } }
async function okna() { return self.clients.matchAll({ type: "window", includeUncontrolled: true }); }
async function ukaz(p) {
  if (p.done) return;
  /* appka je otevřená na obrazovce: pauzu hlásí sama */
  if (!p.test && (await okna()).some((c) => c.visibilityState === "visible")) return;
  const uz = await self.registration.getNotifications({ tag: "pauza" });
  if (uz.some((n) => n.data && n.data.tok === p.tok)) return;
  const o = { body: [p.ex, p.sub].filter(Boolean).join("\n"), tag: "pauza", renotify: true, icon: "icon-192.png", badge: "badge-96.png", lang: "cs", timestamp: p.end, data: { tok: p.tok, ex: p.ex } };
  if (p.silent) o.silent = true; else if (p.vib) o.vibrate = [200, 100, 200, 100, 300];
  await self.registration.showNotification("Pauza skončila", o);
  /* ať po zavření upozornění nepřijde znovu jinou cestou */
  const ted = await pauza();
  if (ted && ted.tok === p.tok) { try { await (await caches.open(PC)).put("./__pauza", new Response(JSON.stringify({ ...ted, done: true }))); } catch (e) {} }
}
/* prohlížeč chce po každém pushi nějaké upozornění; když není co hlásit, ukáže se a hned zmizí */
async function nic() {
  if ((await okna()).some((c) => c.visibilityState === "visible")) return;
  if ((await self.registration.getNotifications()).length) return;
  await self.registration.showNotification("Série", { tag: "nic", silent: true, icon: "icon-192.png", badge: "badge-96.png" });
  (await self.registration.getNotifications({ tag: "nic" })).forEach((n) => n.close());
}
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    let x = null;
    try { const d = e.data.json(); if (d.message && d.message.event === "message") x = JSON.parse(d.message.message); } catch (err) {}
    if (x && x.s === 2) { /* ověření, že zprávy do telefonu opravdu chodí */
      (await okna()).forEach((c) => c.postMessage({ type: "OVERENO", chk: x.chk }));
      return nic();
    }
    let p = await pauza();
    if (!x || !p || p.off || p.tok !== x.tok) return nic();
    const w = Math.min(8000, p.end - Date.now());
    if (w > 0) { await spi(w); p = await pauza(); if (!p || p.off || p.tok !== x.tok) return nic(); }
    await ukaz(p);
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const ex = (e.notification.data || {}).ex || "";
  e.waitUntil((async () => {
    try { await (await caches.open(PC)).put("./__otevrit", new Response(JSON.stringify({ ex, at: Date.now() }))); } catch (err) {}
    for (const c of await okna()) {
      try { const f = await c.focus(); (f || c).postMessage({ type: "CVIK", ex }); return; } catch (err) {}
    }
    await self.clients.openWindow("./#nosplash");
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== PC).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
