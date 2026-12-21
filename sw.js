/* Shell cache for the new app (preview UI + backend).
   Cache first with background refresh; version.js always network. */
const CACHE = 'wia-shell-v9';
const SHARE_CACHE = 'wia-share-in';
const ASSETS = ['./', './index.html', './js/version.js', './js/backend.js', './js/desktop.js', './js/soc-manual.js', './manifest.json',
  './assets/fonts/fonts.css',
  './assets/fonts/manrope-latin.woff2', './assets/fonts/manrope-latin-ext.woff2',
  './assets/fonts/cairo-arabic.woff2', './assets/fonts/cairo-latin.woff2',
  './assets/fonts/caveat.woff2',
  './assets/fonts/ibm-plex-mono-500.woff2', './assets/fonts/ibm-plex-mono-600.woff2',
  './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(ASSETS.map(a => c.add(a)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== SHARE_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  let reqUrl;
  try { reqUrl = new URL(req.url); } catch (err) { return; }
  if (req.method === 'POST' && reqUrl.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const cache = await caches.open(SHARE_CACHE);
        const meta = {
          title: String(form.get('shared_title') || ''),
          text: String(form.get('shared_text') || ''),
          url: String(form.get('shared_url') || '')
        };
        await cache.put(self.location.origin + '/__wia-share-meta',
          new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
      } catch (err) {}
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.pathname.endsWith('/js/version.js')) return;
  const net = fetch(req).then(r => {
    if (r && r.ok) {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
    }
    return r;
  });
  if (req.mode === 'navigate' || /\/(index\.html|js\/(backend|desktop|soc-manual)\.js)$/.test(reqUrl.pathname)) { e.respondWith(net.catch(async () => (await caches.open(CACHE)).match('./index.html'))); return; }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    try { return await net; } catch (err) {}
    const fallback = await cache.match('./index.html');
    return fallback || Response.error();
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { try { return await c.focus(); } catch (err) {} } }
    return self.clients.openWindow('./');
  })());
});

/* server push: the Worker sends the nudge, we show it and tell any
   open tab to pull the server doc right away (instant sync) */
function readPush(event) {
  const out = { title: '', body: '', tag: '', url: '' };
  let raw = '';
  try { raw = event.data ? event.data.text() : ''; } catch (e) { raw = ''; }
  if (!raw) return out;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
  if (!parsed || typeof parsed !== 'object') { out.body = raw; return out; }
  const layers = [parsed, parsed.notification, parsed.data,
    parsed.notification && parsed.notification.data];
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    if (!out.title && typeof layer.title === 'string') out.title = layer.title;
    if (!out.body && typeof layer.body === 'string') out.body = layer.body;
    if (!out.tag && typeof layer.tag === 'string') out.tag = layer.tag;
    if (!out.url && typeof layer.url === 'string') out.url = layer.url;
  }
  return out;
}
self.addEventListener('push', e => {
  const p = readPush(e);
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    all.forEach(c => { try { c.postMessage({ type: 'wia-sync' }); } catch (err) {} });
    await self.registration.showNotification(p.title || "Where I'm At", {
      body: p.body || 'خطوة صغيرة دلوقتي أحسن من يوم فاضي.',
      tag: p.tag || 'wia-server',
      renotify: true,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      data: { url: p.url || './' }
    });
  })());
});
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    all.forEach(c => { try { c.postMessage({ type: 'wia-sync' }); } catch (err) {} });
  })());
});
