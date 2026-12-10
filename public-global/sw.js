// Global edition service worker (PWA / Microsoft Store package, 2026-12-10). Deliberately small:
// - caches ONLY the core shell: the offline page, the manifest and the main icons (once, at install)
// - page loads always go to the network (a new build is never hidden behind an old cached page); only when the network
//   fails, the offline page is shown
// - never touches the room / Worker API (/api/), other origins (the room Worker, WebSockets), or non-GET requests:
//   no extra Durable Object reads or Cloudflare requests; the game's other files use the browser's normal HTTP cache
const CACHE = 'samguk-shell-v2';
// (/offline, not /offline.html: Cloudflare Pages redirects *.html to the clean URL, and a redirected response cannot
// answer a page load)
const CORE = ['/offline', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/offline')));
    return;
  }
  if (CORE.includes(url.pathname)) e.respondWith(caches.match(req).then((r) => r || fetch(req)));
});
