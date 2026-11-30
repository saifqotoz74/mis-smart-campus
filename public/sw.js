'use strict';
// Offline shell only. The app code (HTML, JS, CSS, icons) is cached so the app opens without a network.
// Nothing under /api/ is ever read from or written to a cache: private school data always comes live from the server.
const CACHE = 'mis-shell-v14';
const SHELL = ['/', '/index.html', '/styles.css', '/app.js', '/i18n.js', '/qr.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/next/')) return; // network only; the new app is not cached here
  if (!SHELL.includes(url.pathname) && !req.mode.startsWith('navigate')) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? '/index.html' : req, copy)); }
    return res;
  }).catch(() => caches.match(req.mode === 'navigate' ? '/index.html' : req).then((r) => r || new Response('Offline', { status: 503 }))));
});
