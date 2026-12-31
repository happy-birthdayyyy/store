// Needed for the installable app. Pages always come from the network, so prices and stock are never stale.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:18px system-ui;text-align:center;padding:40px 20px"><h1>No internet</h1><p>Check your connection and try again.</p><p><a href="">Try again</a></p>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
