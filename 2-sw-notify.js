/* Where I'm At - notification service worker.
   js/app.js registers this file as '2-sw-notify.js' and does two things with
   the registration: it opens the push subscription through it (reg.pushManager
   .subscribe with the app's VAPID key, then POSTs the subscription to the push
   worker's /subscribe) and it shows every local notification through it
   (reg.showNotification). Nothing is posted to this worker by postMessage, so
   there is no message handler here.
   No fetch handler, on purpose: this worker never caches and never serves a
   file, so the app keeps loading straight from the network and a deploy lands
   the moment there is a connection. */
const ICON = 'assets/duck/duck-tired.webp';
const DEFAULT_TITLE = "Where I'm At";
const DEFAULT_BODY = 'A small block now beats a blank day. Even 10 minutes counts.';

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });

/* The push worker decides what a reminder says. Take a title and body from it
   when it sends them - flat, or wrapped in notification/data - and fall back to
   the app's own evening line when a push carries no text at all. */
function readPush(event) {
  const out = { title: '', body: '', tag: '', url: '' };
  let raw = '';
  try { raw = event.data ? event.data.text() : ''; } catch (e) { raw = ''; }
  if (!raw) return out;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
  if (!parsed || typeof parsed !== 'object') { out.body = raw; return out; }
  const layers = [parsed, parsed.notification, parsed.data, parsed.notification && parsed.notification.data];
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
  e.waitUntil(self.registration.showNotification(p.title || DEFAULT_TITLE, {
    body: p.body || DEFAULT_BODY,
    tag: p.tag || 'flow',
    renotify: true,
    icon: ICON,
    badge: ICON,
    data: { url: p.url || './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const data = e.notification.data || {};
  const target = typeof data.url === 'string' && data.url ? data.url : './';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (!('focus' in c)) continue;
      try {
        if (target !== './' && 'navigate' in c) await c.navigate(target);
        return await c.focus();
      } catch (err) {}
    }
    return self.clients.openWindow(target);
  })());
});
