// Service Worker: hält die App offline verfügbar.
// Reisedaten liegen NICHT hier, sondern nur im lokalen Speicher des Geräts.
// Live-Daten (Wetter, Kp) laufen nicht über den Cache, die App speichert sie selbst.
const CACHE = 'travelbuddy-v10';
const SHELL = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/app.js', 'js/util.js', 'js/model.js', 'js/state.js', 'js/codec.js', 'js/live.js', 'js/views.js', 'js/sun.js', 'js/map.js',
  'data/world.json', 'data/airports.json', 'data/cities.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
  'examples/beispiel.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Netzwerk zuerst (Updates kommen an), offline aus dem Cache
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
