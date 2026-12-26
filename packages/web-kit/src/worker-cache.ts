import { BLOCKED_CONTENT_SIGNAL, isBlockedAgent, prefersMarkdown } from './agent-http.ts'
import { withSecurityHeaders } from './security-headers.ts'

export const DEFAULT_PUBLIC_CACHE_CONTROL = 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800'

export interface WorkerCacheStore {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}
export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void
}
export interface CachePolicy {
  buildVersion: string
  queryKeys?: readonly string[] | ((pathname: string) => readonly string[])
  isLegacyPath?: (pathname: string) => boolean
}

type Fetch = (request: Request) => Promise<Response> | Response
export interface WorkerHandlerOptions extends CachePolicy {
  fetchAsset: Fetch
  fetchStart: Fetch
  getCache?: () => WorkerCacheStore | undefined
}

function getDefaultCache() {
  return (globalThis.caches as (CacheStorage & { default?: WorkerCacheStore }) | undefined)?.default
}

export function isLegacyRedirectPath(pathname: string) {
  return pathname === '/' || /^\/(?:about\/?$|guide(?:\/|$))/.test(pathname)
}

export function isCacheableResponse(response: Response) {
  const { headers, status } = response
  return (
    status === 200 &&
    !headers.has('set-cookie') &&
    !/(?:^|,)\s*(?:private|no-store|no-cache)\b/i.test(headers.get('cache-control') ?? '') &&
    !headers
      .get('vary')
      ?.split(',')
      .some((token) => !['accept', 'accept-encoding'].includes(token.trim().toLowerCase()))
  )
}

export function buildWorkerCacheKey(
  request: Request,
  { buildVersion, queryKeys = ['node', 'view'], isLegacyPath }: CachePolicy,
): Request | null {
  if (!['GET', 'HEAD'].includes(request.method) || request.headers.has('authorization')) return null
  const url = new URL(request.url)
  if (isLegacyRedirectPath(url.pathname) || isLegacyPath?.(url.pathname)) return null
  // Even an empty query must reach the canonical OG redirect.
  if (/^\/[^/]+\/og\//.test(url.pathname) && request.url.split('#', 1)[0]!.includes('?')) return null
  const format = prefersMarkdown(request.headers.get('accept')) ? 'md' : 'html'
  const key = new URL(url.origin)
  key.pathname = '/__worker_cache__/' + encodeURIComponent(buildVersion.trim() || 'dev') + '/' + format + url.pathname
  for (const name of typeof queryKeys === 'function' ? queryKeys(url.pathname) : queryKeys) {
    for (const value of url.searchParams.getAll(name)) key.searchParams.append(name, value)
  }
  return new Request(key)
}

export function createWorkerHandler(options: WorkerHandlerOptions) {
  const { fetchAsset, fetchStart, getCache = getDefaultCache } = options
  return async function handle(request: Request, ctx?: WorkerExecutionContext) {
    const head = request.method === 'HEAD'
    function finish(response: Response) {
      if (head && response.body) {
        void response.body.cancel()
        response = new Response(null, response)
      }
      return withSecurityHeaders(response)
    }

    if (isBlockedAgent(request.headers.get('user-agent'))) {
      return finish(
        new Response('Forbidden', {
          status: 403,
          headers: {
            'Content-Signal': BLOCKED_CONTENT_SIGNAL,
            'X-Robots-Tag': 'noindex, noai, noimageai',
          },
        }),
      )
    }
    if (request.method === 'GET' || head) {
      const asset = await fetchAsset(request)
      if (asset.status !== 404) return finish(asset)
    }
    const key = buildWorkerCacheKey(request, options)
    const cache = key ? getCache() : undefined
    if (cache && key) {
      try {
        const hit = await cache.match(key)
        if (hit) return finish(hit)
      } catch {
        // A Cache API outage must not take down SSR.
      }
    }
    const response = finish(await fetchStart(request))
    if (!key || !isCacheableResponse(response)) return response
    if (!response.headers.has('cache-control')) response.headers.set('Cache-Control', DEFAULT_PUBLIC_CACHE_CONTROL)
    if (cache && !head) {
      const copy = response.clone()
      const write = Promise.resolve()
        .then(() => cache.put(key, copy))
        .catch(() => {
          // Cache writes are best-effort, including in local previews.
        })
      if (ctx) ctx.waitUntil(write)
      else await write
    }
    return response
  }
}
