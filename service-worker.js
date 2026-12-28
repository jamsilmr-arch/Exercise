const CACHE_NAME = 'jhp-v91';
const CORE_FILES = [
  './',
  'index.html',
  'home.html',
  'routine.html',
  'analysis.html',
  'diet.html',
  'settings.html',
  'style.css',
  'data.js',
  'coaching.js',
  'firebase-init.js',
  'app.js',
  'onboarding.js',
  'home.js','diet.js',
  'routine.js',
  'analysis.js',
  'inbody.js',
  'settings.js',
  'manifest.webmanifest',
  'icon.svg', 'logo.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).pathname.endsWith('service-worker.js')) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

self.addEventListener('message', (event) => { if (event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
