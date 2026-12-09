// Service worker: מאפשר להתקין את משקיעון כאפליקציה ולפתוח אותו גם בלי אינטרנט.
// - קוד האפליקציה והמחירים: קודם מהרשת (תמיד הגרסה העדכנית), ואם אין רשת - מהמטמון.
// - לוגואים, אייקונים וגופנים: קודם מהמטמון (מהיר), ומתעדכנים ברקע.
// הנתונים של הילדים לא כאן - הם ב-localStorage, ולא נוגעים בהם.
const CACHE = 'mashkiyon-v2';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'cards.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/store.js',
  'js/portfolio.js',
  'js/assets.js',
  'js/lessons.js',
  'js/cards.js',
  'data/prices.json',
  'icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (request.mode === 'navigate') return cache.match('index.html');
    throw new Error('offline');
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  const refresh = fetch(request).then((res) => {
    if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  return hit || (await refresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !isFont) return;
  const isStatic = isFont || /\/(logos|icons|vendor)\//.test(url.pathname);
  event.respondWith(isStatic ? cacheFirst(request) : networkFirst(request));
});
