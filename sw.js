/* Série – service worker. Každá verze appky má vlastní paměť; nová verze čeká, až uživatel klepne na Aktualizovat. */
const V = "serie-3.10.2-04bbfe65";
const PC = "serie-pauza";
const TC = "serie-telo-4";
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
  if (p.silent) o.silent = true; else if (p.vib) o.vibrate = [700, 160, 700, 160, 1200];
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
    /* zpráva je schválně prázdná: co ukázat, ví jen telefon */
    const c = await caches.open(PC), o = await c.match("./__overit"), v = o ? await o.json() : null;
    if (v && Date.now() - v.at < 60000) { /* ověření, že zprávy do telefonu opravdu chodí */
      await c.delete("./__overit"); (await okna()).forEach((w) => w.postMessage({ type: "OVERENO", chk: v.chk })); return nic();
    }
    let p = await pauza();
    const w = p ? p.end - Date.now() : 0;
    /* zrušená pauza, už ukázané upozornění nebo opožděná zpráva z minulé pauzy */
    if (!p || p.off || p.done || w > 12000 || w < -120000) return nic();
    if (w > 0) { const tok = p.tok; await spi(w); p = await pauza(); if (!p || p.off || p.tok !== tok) return nic(); }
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
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== PC && k !== TC).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  /* verze a nastavení vždy čerstvé z internetu */
  if (/\/(version|config)\.json$/.test(u.pathname)) return;
  if (/\/(telo-[mf]-\d+\.bin|odpocet-\d+\.mp4)$/.test(u.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(TC), hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit;
      const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()).catch(() => {});
      return r;
    })());
    return;
  }
  if (e.request.mode === "navigate" && !/\/[^\/]+\.html$/.test(u.pathname.replace(/\/index\.html$/, "/"))) {
    e.respondWith(caches.open(V).then((c) => c.match("./index.html")).then((hit) => hit || fetch(e.request)));
    return;
  }
  e.respondWith(caches.open(V).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
  /* ostatní stránky (např. soukromi.html) jdou z internetu */
});
