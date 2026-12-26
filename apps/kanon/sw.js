// The build prepends the content version and sorted precache URLs.
const prefix = 'key-guides-kanon-'
const cacheName = prefix + version

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(urls)))
})

// Let tabs using the previous build finish before removing their assets.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  // Evidence links are document navigations too. Keep their original MIME types.
  if (url.pathname !== '/' && urls.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName }).then((hit) => hit ?? fetch(request)))
  } else if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/', { cacheName })))
  }
})
