// App-Hülle und letzter Datenstand für unterwegs. Geschrieben wird immer online.
const SHELL = 'shell-v4';
const DATA = 'data-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg', '/hawaii.webp'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'clear') e.waitUntil(caches.delete(DATA)); });

async function networkFirst(req, cacheName, key) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/export' || url.pathname.endsWith('/calendar')) return;
    e.respondWith(networkFirst(e.request, DATA, url.pathname));
  } else if (e.request.mode === 'navigate') {
    e.respondWith(networkFirst(e.request, SHELL, '/'));
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/gerichte/') || url.pathname === '/hawaii.webp') {
    // Dateien mit festem Inhalt. Wer ein Bild austauscht, gibt ihm einen neuen Namen oder erhöht SHELL.
    e.respondWith(caches.open(SHELL).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      // Kurz nach einem Deploy kommt für neue Dateien manchmal noch die Startseite zurück: nie speichern.
      if (res.ok && !res.headers.get('content-type')?.includes('text/html')) await c.put(e.request, res.clone());
      return res;
    }));
  }
});
