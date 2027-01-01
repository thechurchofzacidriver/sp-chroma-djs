'use strict';
const CACHE_NAME = 'sp-chroma-djs-v6.9.1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './audio-engine.js',
  './smart-dice.js',
  './scheduler-worker.js',
  './fx-stage.js',
  './bass-styles.js',
  './bass-engine.js',
  './bass-dice.js',
  './bass-ui.js',
  './chord-engine.js',
  './chord-ui.js',
  './live-fx.js',
  './perform.js',
  './presets.js',
  './live-stage.js',
  './live-view.js',
  './app.js',
  './inbox.js',
  './knobs-ui.js',
  './manifest.json',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => /^sp-chroma-djs-v/.test(k) && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first strategy: fresh updates online, cached fallback offline.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.status === 200 && e.request.url.startsWith(self.location.origin)) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((cached) => cached || caches.match('./index.html')))
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
