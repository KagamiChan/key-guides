// Vite prepends the build version and sorted asset URLs.
const prefix = 'key-guides-air-'
const name = prefix + version

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(name).then((cache) => cache.addAll(assets.map((url) => new Request(url, { cache: 'reload' })))),
  )
})

// Let tabs using the previous build finish before retiring their assets.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== name).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match('/', { cacheName: name })))
  } else if (assets.includes(url.pathname)) {
    // Match the same URL used for installation, including on hosts that vary by Origin.
    event.respondWith(caches.match(request.url, { cacheName: name }).then((hit) => hit || fetch(request)))
  }
})
