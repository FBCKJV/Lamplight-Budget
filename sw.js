// Lamplight Budget: keeps the app itself on the phone so it opens with no signal.
// The budget is never in here; it lives in localStorage. Raise the number on every deploy.
const CACHE = 'lamplight-budget-v6';
const SCAN = 'lamplight-budget-scan-1';
const SHELL = ['./', './index.html', './style.css', './js/core.js', './js/app.js', './js/scan.js', './js/sync.js', './js/config.js', './js/home.js', './js/tips.js', './privacy.html', './manifest.json', './fonts/fonts.css', './fonts/literata.woff2',
  './fonts/atkinson-400.woff2', './fonts/atkinson-700.woff2', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
// Only this app's own old copies: other apps on the same address keep their files here too
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lamplight-budget-v') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// The saved copy answers first, so index, code and styles always come from the same version
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // The scanner is big, so it's only fetched the first time someone scans, and kept through updates
  if (new URL(e.request.url).pathname.includes('/scan/')) {
    e.respondWith(caches.open(SCAN).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
