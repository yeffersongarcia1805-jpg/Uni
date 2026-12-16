const CACHE_NAME = 'uni-ucsm-v10';
const BASE = '/Uni/';

// Archivos estáticos a cachear al instalar
// NOTA: Chart.js y PDF.js son lazy-load — el SW los cachea dinámicamente
// en el fetch handler la primera vez que se descargan, no al instalar.
const STATIC_ASSETS = [
  BASE + 'uni.html',
  BASE + 'manifest.json',
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap'
];

// ── INSTALL: cachear archivos estáticos ──────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(STATIC_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

// ── ACTIVATE: limpiar caches viejos ──────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ── FETCH: red primero para la página, cache-first para fuentes/CDN ─────────
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = event.request.url;

  // Navegaciones y uni.html: red primero (para recibir siempre la versión
  // nueva publicada en GitHub) y caché como respaldo sin conexión.
  const esPagina = event.request.mode === 'navigate' || url.includes('uni.html');
  if (esPagina) {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response && response.status === 200 && response.type !== 'opaque') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true })
          .then(cached => cached || caches.match(BASE + 'uni.html')))
    );
    return;
  }

  // Fuentes, CDN y manifest: cache-first
  const isStatic = STATIC_ASSETS.some(a => a !== BASE + 'uni.html' && url.includes(a.replace(BASE, '')))
    || url.includes('fonts.googleapis')
    || url.includes('fonts.gstatic')
    || url.includes('cdnjs.cloudflare.com');

  if (isStatic) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (!response || response.status !== 200) return response;
          const clone = response.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
          return response;
        }).catch(() => Response.error()); // sin red: no devolver HTML en lugar de un script
      })
    );
    return;
  }

  // Todo lo demás: red primero, cache como fallback
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (!response || response.status !== 200 || response.type === 'opaque') return response;
        const clone = response.clone();
        caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
