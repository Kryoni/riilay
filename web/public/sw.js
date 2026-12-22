const CACHE = 'relay-shell-__BUILD_ID__';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Cache the current bundled entry and assets together; no Drive requests or credentials.
    const cache = await caches.open(CACHE);
    const response = await fetch('/index.html', { cache: 'reload' });
    if (!response.ok) throw new Error('riilay shell unavailable');
    const html = await response.clone().text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"<>]+)"/g)].map(match => match[1]);
    await cache.addAll([...new Set(['/manifest.webmanifest','/relay.svg','/icons/apple-touch-icon.png',...assets])]);
    await cache.put('/index.html', response);
    // Update on the next app opening, preserving any draft in the active tab.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => { for (const key of await caches.keys()) if (key.startsWith('relay-shell-') && key !== CACHE) await caches.delete(key); await self.clients.claim(); })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || event.request.headers.has('Authorization')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(event.request); }
      catch { return await (await caches.open(CACHE)).match('/index.html') || Response.error(); }
    })());
    return;
  }
  if (!url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/icons/') && !['/manifest.webmanifest','/relay.svg'].includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE); const saved = await cache.match(event.request);
    if (saved) return saved;
    const response = await fetch(event.request); if (response.ok) await cache.put(event.request, response.clone()); return response;
  })());
});
