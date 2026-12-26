import { CacheFirst, NetworkFirst, Serwist, type PrecacheEntry } from 'serwist'

declare const self: ServiceWorkerGlobalScope & { __SW_MANIFEST: PrecacheEntry[] }

const serwist = new Serwist({
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: { cleanupOutdatedCaches: true, cleanURLs: false },
  runtimeCaching: [
    {
      matcher: ({ sameOrigin, url }) =>
        sameOrigin &&
        (url.pathname.startsWith('/assets/') ||
          /\/[0-9a-f]{64}\/(?:sections\/[-a-z0-9]+|manifest|planner|search)\.json$/.test(url.pathname)),
      handler: new CacheFirst(),
    },
    {
      matcher: ({ sameOrigin, request, url }) =>
        sameOrigin &&
        (request.mode === 'navigate' ||
          url.pathname.includes('/guide-markdown/') ||
          ['/sitemap.xml', '/llms.txt', '/robots.txt', '/manifest.webmanifest'].includes(url.pathname) ||
          request.destination === 'image'),
      handler: new NetworkFirst(),
    },
  ],
  fallbacks: {
    entries: [{ url: '/offline.html', matcher: ({ request }) => request.mode === 'navigate' }],
  },
})

serwist.addEventListeners()
