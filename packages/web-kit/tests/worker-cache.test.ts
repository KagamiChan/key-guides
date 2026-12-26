import { expect, test } from 'vitest'
import { localize } from '@key-guides/core'
import { createWorkerHandler, isCacheableResponse, buildWorkerCacheKey } from '../src/worker.ts'
import { discovery } from '../src/discovery.ts'

const origin = 'https://guide.example'
const label = localize(() => 'Dream')
const site = { origin, name: 'Guide', pages: [{ path: '/guide/dream', label, description: label, section: 'dream' }] }
const request = (path: string, accept = 'text/html', method = 'GET') =>
  new Request(origin + path, { method, headers: { accept } })
test('GET, HEAD and negotiated discovery share only equivalent representations', async () => {
  const saved = new Map<string, Response>()
  let renders = 0
  const handle = createWorkerHandler({
    buildVersion: 'abc-2026',
    getCache: () => ({
      async match(key) {
        return saved.get((key as Request).url)?.clone()
      },
      async put(key, res) {
        saved.set((key as Request).url, res)
      },
    }),
    fetchAsset: () => new Response(null, { status: 404 }),
    fetchStart: (req) =>
      new Response('page ' + ++renders, {
        headers: { 'Content-Type': 'text/html' },
        status: req.url.includes('missing') ? 404 : 200,
      }),
    discover: discovery(site, async (lang, id) => lang + '/' + id),
  })
  const path = '/zh/guide/dream'
  const head = await handle(request(path, 'text/html', 'HEAD'))
  expect(head.body).toBeNull()
  expect(saved.size).toBe(0)
  const page = await handle(request(path))
  expect(page.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
  expect(page.headers.get('Vary')).toBe('Accept')
  expect(await (await handle(request(path, 'text/markdown;q=.1,text/html'))).text()).toEqual(await page.text())
  expect((await handle(request(path, 'text/html', 'HEAD'))).body).toBeNull()
  expect(renders).toBe(2)
  const md = await handle(request(path, 'text/markdown'))
  expect(md.headers.get('Content-Type')).toMatch(/^text\/markdown/)
  expect(await md.text()).toBe('zh-CN/dream')
  expect(saved.size).toBe(2)
  expect(await (await handle(request('/zh/guide-markdown/dream'))).text()).toBe('zh-CN/dream')
  const missing = await handle(request('/en/guide/missing'))
  expect(missing.status).toBe(404)
  expect(missing.headers.get('X-Frame-Options')).toBe('DENY')
  expect(saved.size).toBe(3)
  expect((await handle(request('/'))).status).toBe(308)
  expect(await (await handle(request('/llms.txt'))).text()).toContain(origin + '/ja/guide-markdown/dream')
  expect(await (await handle(request('/sitemap.xml'))).text()).toContain(origin + path)
  expect((await handle(request('/robots.txt'))).headers.get('X-Content-Type-Options')).toBe('nosniff')
})
test('sensitive responses and redirects cannot poison the shared cache', () => {
  for (const [name, value] of [
    ['Vary', 'Accept, COOKIE'],
    ['Cache-Control', 'max-age=10, private'],
    ['Cache-Control', 'no-store'],
    ['Set-Cookie', 'x=1'],
  ])
    expect(isCacheableResponse(new Response('private', { headers: { [name]: value } }))).toBe(false)
  for (const path of ['/', '/about', '/guide/x', '/en/og/home.png?x', '/en/og/home.png?'])
    expect(buildWorkerCacheKey(request(path), 'v1')).toBeNull()
  const req = request('/ja/')
  expect(buildWorkerCacheKey(req, 'v1')?.url).not.toBe(buildWorkerCacheKey(req, 'v2')?.url)
})
