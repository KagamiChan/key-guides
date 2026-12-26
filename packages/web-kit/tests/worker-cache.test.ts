import { expect, test, vi } from 'vitest'
import {
  buildWorkerCacheKey,
  createWorkerHandler,
  DEFAULT_PUBLIC_CACHE_CONTROL,
  HTML_CONTENT_SECURITY_POLICY,
  BLOCKED_CONTENT_SIGNAL,
  prefersMarkdown,
  type WorkerCacheStore,
} from '@key-guides/web-kit/worker'

const policy = { buildVersion: 'build-1' }
const path = '/en/guide/day'
const req = (suffix = '', init?: RequestInit) => new Request('https://example.org' + path + suffix, init)

function setup(
  fetchStart = (request: Request) =>
    new Response(request.headers.get('accept') ?? 'HTML', { headers: { 'Content-Type': 'text/html' } }),
) {
  const entries = new Map<string, Response>()
  const store: WorkerCacheStore = {
    async match(key) {
      return entries.get(key.url)?.clone()
    },
    async put(key, response) {
      entries.set(key.url, response)
    },
  }
  const start = vi.fn(fetchStart)
  const asset = vi.fn(() => new Response(null, { status: 404 }))
  const handle = createWorkerHandler({ ...policy, fetchAsset: asset, fetchStart: start, getCache: () => store })
  return { handle, start, asset, entries, store }
}

test('normalizes public keys, partitions formats/builds and keeps repeated meaningful parameters', () => {
  const key = (suffix: string) => buildWorkerCacheKey(req(suffix), policy)!.url
  expect(key('?node=42&view=chart&utm=1')).toBe(key('?view=chart&node=42'))
  expect(key('?node=1')).not.toBe(key('?node=1&node=2'))
  expect(key('')).not.toBe(buildWorkerCacheKey(req(), { buildVersion: 'build-2' })!.url)
  const custom = buildWorkerCacheKey(req('?day=2&view=chart'), {
    ...policy,
    queryKeys: (p) => (p === path ? ['day'] : []),
  })
  expect(new URL(custom!.url).search).toBe('?day=2')
  expect(buildWorkerCacheKey(req(), { ...policy, isLegacyPath: (p) => p === path })).toBeNull()
  expect(buildWorkerCacheKey(req('', { method: 'HEAD' }), policy)!.url).toBe(key(''))
  for (const pathname of ['/', '/about', '/guide/day', '/zh/og/home.png?', '/en/og/day.png?utm=1'])
    expect(buildWorkerCacheKey(new Request('https://example.org' + pathname), policy)).toBeNull()
  expect(buildWorkerCacheKey(req('', { method: 'POST' }), policy)).toBeNull()
  expect(buildWorkerCacheKey(req('', { headers: { authorization: 'Bearer demo' } }), policy)).toBeNull()
})

test('negotiates markdown only when explicitly preferred', () => {
  expect(prefersMarkdown('text/markdown; q=0, */*')).toBe(false)
  expect(prefersMarkdown('text/markdown; q=.5, text/html')).toBe(false)
  expect(prefersMarkdown('text/markdown; title="x, y;q=0", text/html')).toBe(true)
  expect(prefersMarkdown('*/*')).toBe(false)
})

test('serves secured hits and misses with independent Markdown entries and background writes', async () => {
  const { handle, start, entries } = setup()
  const writes: Promise<unknown>[] = []
  const html = await handle(req(), { waitUntil: (promise) => writes.push(promise) })
  expect(html.headers.get('cache-control')).toBe(DEFAULT_PUBLIC_CACHE_CONTROL)
  expect(html.headers.get('content-security-policy')).toBe(HTML_CONTENT_SECURITY_POLICY)
  expect(html.headers.get('x-frame-options')).toBe('DENY')
  expect(await html.text()).toBe('HTML')
  expect(writes).toHaveLength(1)
  await Promise.all(writes)
  const hit = await handle(req('?utm=test'))
  expect(hit.headers.get('x-content-type-options')).toBe('nosniff')
  expect(await hit.text()).toBe('HTML')
  const md = await handle(req('', { headers: { Accept: 'text/markdown' } }))
  expect(await md.text()).toBe('text/markdown')
  expect(entries.size).toBe(2)
  expect(start).toHaveBeenCalledTimes(2)
})

test('HEAD misses, hits, errors and assets are bodyless and never populate cache', async () => {
  const { handle, start, entries, asset } = setup()
  const head = req('', { method: 'HEAD' })
  expect((await handle(head)).body).toBeNull()
  expect(entries.size).toBe(0)
  await handle(req())
  expect((await handle(head)).body).toBeNull()
  expect(start).toHaveBeenCalledTimes(2)
  asset.mockReturnValueOnce(new Response('asset'))
  expect((await handle(head)).body).toBeNull()
  expect((await setup(() => new Response('missing', { status: 404 })).handle(head)).body).toBeNull()
})

test.each([
  [404, {}],
  [302, {}],
  [200, { Vary: 'Accept, Cookie' }],
  [200, { Vary: '*' }],
  [200, { 'Cache-Control': 'public, private' }],
  [200, { 'Cache-Control': 'no-store' }],
  [200, { 'Set-Cookie': 'id=1' }],
] as [number, HeadersInit][])('does not cache %i %j', async (status, headers) => {
  const { handle, entries } = setup(() => new Response('data', { status, headers }))
  expect((await handle(req())).status).toBe(status)
  expect(entries.size).toBe(0)
})

test('blocks before assets and SSR, with security headers on non-HTML responses', async () => {
  const { handle, asset, start } = setup()
  const response = await handle(req('', { headers: { 'User-Agent': 'ClaudeBot/1.0' } }))
  expect(response.status).toBe(403)
  expect(response.headers.get('content-signal')).toBe(BLOCKED_CONTENT_SIGNAL)
  expect(response.headers.get('content-security-policy')).toBeNull()
  expect(response.headers.get('permissions-policy')).toContain('camera=()')
  expect(asset).not.toHaveBeenCalled()
  asset.mockReturnValueOnce(new Response('static', { headers: { 'Referrer-Policy': 'no-referrer' } }))
  const file = await handle(req())
  expect(file.headers.get('referrer-policy')).toBe('no-referrer')
  expect(file.headers.get('x-content-type-options')).toBe('nosniff')
  expect(start).not.toHaveBeenCalled()
})

test('falls back to origin on cache errors', async () => {
  const { handle, store } = setup()
  store.match = store.put = async () => {
    throw Error('cache unavailable')
  }
  expect(await (await handle(req())).text()).toBe('HTML')
})
