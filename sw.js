/* Shell cache for the installed app.
   Cache first, so the app is on screen the moment it is tapped and works with no
   network at all. The newest file is fetched in the background on every load, so
   the cache is never more than one load behind, and the page's own version check
   (js/version.js, always from the network) reloads the page the moment it sees a
   build it is not running. It is registered only inside the installed shell,
   never in a browser tab. */
const CACHE = 'wia-shell-v4';
const SHARE_CACHE = 'wia-share-in';
const ASSETS = ['./', './index.html', './css/flow.css', './js/version.js', './js/app.js', './manifest.json', './assets/fonts/caveat.woff2', './assets/fonts/3-aref-ruqaa.woff2', './assets/fonts/bricolage-grotesque.woff2', './assets/fonts/archivo.woff2', './assets/fonts/ibm-plex-mono-400.woff2', './assets/fonts/ibm-plex-mono-500.woff2', './assets/fonts/ibm-plex-mono-600.woff2', './assets/fonts/ibm-plex-sans-arabic-400.woff2', './assets/fonts/ibm-plex-sans-arabic-500.woff2', './assets/fonts/ibm-plex-sans-arabic-600.woff2', './assets/fonts/ibm-plex-sans-arabic-700.woff2', './assets/duck/duck-tired.webp', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).catch(() => {}).then(() => self.skipWaiting()));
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
        const image = form.get('image');
        if (image && typeof image !== 'string' && image.size) {
          await cache.put(self.location.origin + '/__wia-share-image',
            new Response(image, { headers: { 'Content-Type': image.type || 'image/jpeg' } }));
        } else {
          await cache.delete(self.location.origin + '/__wia-share-image');
        }
      } catch (err) {}
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  let u;
  try { u = new URL(req.url); } catch (err) { return; }
  if (u.origin !== self.location.origin) return;   // the sync API is never cached
  if (u.pathname.endsWith('/js/version.js')) return;  // version check must see the network
  const net = fetch(req).then(r => {
    if (r && r.ok) {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
    }
    return r;
  });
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
self.addEventListener('push', e => {
  e.waitUntil(self.registration.showNotification('Nothing logged today', {
    body: 'A small block now beats a blank day. Even 10 minutes counts.',
    tag: 'flow-evening', renotify: true,
    icon: 'assets/duck/duck-tired.webp', badge: 'assets/duck/duck-tired.webp'
  }));
});
