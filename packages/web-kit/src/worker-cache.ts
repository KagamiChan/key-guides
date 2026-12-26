import { DEFAULT_LANG, LANG_KEY, languageFromPrefix } from '@key-guides/core'
import { prefersMarkdown } from './agent-http.ts'
import { withSecurityHeaders } from './security-headers.ts'

export type WorkerExecutionContext = { waitUntil(promise: Promise<unknown>): void }
export type WorkerCacheStore = Pick<Cache, 'match' | 'put'>
type Handler = (req: Request) => Promise<Response> | Response
export interface WorkerOptions {
  fetchAsset: Handler
  fetchStart: Handler
  getCache?: () => WorkerCacheStore | undefined
  buildVersion: string
  discover?: (request: Request) => Promise<Response | undefined>
  socialCard?: Handler
}
function preferredLanguage(header: string | null) {
  const ranges = (header ?? '')
    .toLowerCase()
    .split(',')
    .map((range) => {
      const [tag, weight = 'q=1'] = range.trim().split(/\s*;\s*/)
      return { locale: languageFromPrefix(tag.split('-')[0]), q: Number(weight.slice(2)) }
    })
  return ranges.filter((r) => r.locale && r.q > 0 && r.q <= 1).sort((a, b) => b.q - a.q)[0]?.locale ?? DEFAULT_LANG
}
function legacy(path: string) {
  return /^\/(?:about\/?|guide(?:\/.*)?)?$/.test(path)
}
export function buildWorkerCacheKey(request: Request, version: string) {
  const url = new URL(request.url)
  if (
    !['GET', 'HEAD'].includes(request.method) ||
    legacy(url.pathname) ||
    request.headers.has('authorization') ||
    request.headers.has('cookie') ||
    (/^\/[^/]+\/og\//.test(url.pathname) && request.url.split('#')[0].includes('?'))
  )
    return null
  const format = prefersMarkdown(request.headers.get('accept')) ? 'md' : 'html'
  url.pathname = '/__worker_cache__/' + encodeURIComponent(version) + '/' + format + url.pathname
  return new Request(url)
}
export function isCacheableResponse(response: Response) {
  const headers = response.headers
  return (
    response.status === 200 &&
    !headers.has('set-cookie') &&
    !/(?:^|,)\s*(?:private|no-store|no-cache)\b/i.test(headers.get('cache-control') ?? '') &&
    !(headers.get('vary') ?? '')
      .split(',')
      .some((v) => !['', 'accept', 'accept-encoding'].includes(v.trim().toLowerCase()))
  )
}
export function createWorkerHandler({
  fetchAsset,
  fetchStart,
  getCache = () => (globalThis.caches as CacheStorage & { default?: Cache })?.default,
  buildVersion,
  discover,
  socialCard,
}: WorkerOptions) {
  return async (request: Request, ctx?: WorkerExecutionContext) => {
    const url = new URL(request.url)
    const head = request.method === 'HEAD'
    const finish = (response: Response) => {
      if (head) {
        void response.body?.cancel()
        response = new Response(null, response)
      }
      return withSecurityHeaders(response)
    }
    if (!head && request.method !== 'GET') return finish(await fetchStart(request))
    if (url.pathname === '/') {
      const locale = preferredLanguage(request.headers.get('accept-language'))
      return finish(
        new Response(null, {
          status: 308,
          headers: {
            Location: '/' + LANG_KEY[locale] + '/' + url.search,
            Vary: 'Accept-Language',
            'Cache-Control': 'no-store',
          },
        }),
      )
    }
    if (legacy(url.pathname))
      return finish(
        new Response(null, {
          status: 308,
          headers: { Location: '/' + LANG_KEY[DEFAULT_LANG] + url.pathname + url.search },
        }),
      )
    const asset = await fetchAsset(request)
    if (asset.status !== 404) {
      if (asset.ok && /^\/publication\/[a-f0-9]{64}\//.test(url.pathname)) {
        const immutable = new Response(asset.body, asset)
        immutable.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
        return finish(immutable)
      }
      return finish(asset)
    }
    const key = buildWorkerCacheKey(request, buildVersion)
    const cache = key ? getCache() : undefined
    if (cache && key) {
      const hit = await cache.match(key).catch(() => undefined)
      if (hit) return finish(hit)
    }
    const req = head ? new Request(request, { method: 'GET' }) : request
    const origin =
      socialCard && /^\/[^/]+\/og\//.test(url.pathname)
        ? await socialCard(req)
        : ((await discover?.(req)) ?? (await fetchStart(req)))
    const response = new Response(origin.body, origin)
    if (
      /^\/[^/]+\/guide(?:-markdown)?\//.test(url.pathname) &&
      !response.headers
        .get('vary')
        ?.split(',')
        .some((v) => v.trim().toLowerCase() === 'accept')
    )
      response.headers.append('Vary', 'Accept')
    if (key && isCacheableResponse(response)) {
      if (!response.headers.has('cache-control'))
        response.headers.set('Cache-Control', 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800')
      if (cache && !head) {
        const write = cache.put(key, response.clone()).catch(() => undefined)
        if (ctx) ctx.waitUntil(write)
        else await write
      }
    }
    return finish(response)
  }
}
