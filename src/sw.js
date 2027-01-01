/* PixelHint offline shell. Keeps the app opening and common files available offline. */
// The build injects a new cache version on each deploy, so each deploy gets a new cache name.
// On activate, caches from older deploys are deleted.
const CACHE = 'pixelhint-__SW_VERSION__';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
const MAX_CACHE_ENTRIES = 100;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Keep the cache small: drop the oldest non-shell entries after a put.
async function trimCache(cache) {
  const keys = await cache.keys();
  let extra = keys.length - MAX_CACHE_ENTRIES;
  if (extra <= 0) return;
  for (const key of keys) {
    if (extra <= 0) break;
    if (APP_SHELL.includes(new URL(key.url).pathname)) continue;
    if (await cache.delete(key)) extra--;
  }
}

async function putInCache(req, res) {
  const cache = await caches.open(CACHE);
  await cache.put(req, res);
  await trimCache(cache);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Only handle same-origin requests.
  if (url.origin !== self.location.origin) return;

  const isNavigation = req.mode === 'navigate';
  const isFontCss = url.pathname === '/api/fonts.css';
  // The manifest is in the app shell. Cache it like other files, so an offline start does not fail.
  const isAsset = /\.(?:js|css|png|jpg|jpeg|svg|webp|woff2?|ttf|otf|webmanifest)$/i.test(url.pathname);

  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/index.html', copy).then(() => trimCache(c)));
          }
          return res;
        })
        .catch(() =>
          caches.open(CACHE).then((cache) =>
            cache.match(req).then((r) => r || cache.match('/index.html'))
          ).then((r) => r || Response.error())
        )
    );
    return;
  }

  if (isFontCss || isAsset) {
    const networkPromise = fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        putInCache(req, copy).catch(() => {});
      }
      return res;
    });
    // Keep the worker alive until the background refresh finishes.
    event.waitUntil(networkPromise.catch(() => undefined));
    // Fonts/assets: serve cache fast, refresh in background when possible.
    event.respondWith(
      caches.open(CACHE)
        .then((cache) => cache.match(req))
        .then((cached) => cached || networkPromise.catch(() => Response.error()))
    );
  }
});
