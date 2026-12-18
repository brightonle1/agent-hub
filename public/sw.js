// Offline support. App files are fetched fresh from the network when it is
// there (so updates show right away) and served from this cache when it is not.
// Your data never goes through here: /api requests are left alone.
const CACHE = 'agent-hub-v5';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/hub.css', 'css/fonts.css', 'icons/icon.svg',
  'js/main.js', 'js/config.js', 'js/grade.js', 'js/links.js', 'js/store.js', 'js/persist.js', 'js/world.js', 'js/agent.js', 'js/graph.js', 'js/sim.js',
  'vendor/three/build/three.module.js',
  'vendor/three/examples/jsm/controls/OrbitControls.js',
  'vendor/three/examples/jsm/loaders/GLTFLoader.js',
  'vendor/three/examples/jsm/utils/SkeletonUtils.js',
  'vendor/three/examples/jsm/utils/BufferGeometryUtils.js',
  'vendor/three/examples/jsm/objects/Reflector.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.ok) (await caches.open(CACHE)).put(e.request, res.clone());
      return res;
    } catch {
      const hit = await caches.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw new Error('Offline and not cached');
    }
  })());
});
