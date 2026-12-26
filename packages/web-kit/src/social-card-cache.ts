export const SOCIAL_CARD_CACHE_CONTROL = 'public, max-age=86400, s-maxage=604800'

const DEFAULT_MAX_ENTRIES = 128
const DEFAULT_MAX_BYTES = 4 * 1024 * 1024

interface SocialCardHandlerOptions<TCard> {
  cards: ReadonlyMap<string, TCard>
  render: (card: TCard, url: URL) => Promise<Uint8Array<ArrayBuffer>>
  maxEntries?: number
  maxBytes?: number
}

function pngResponse(bytes: Uint8Array<ArrayBuffer>) {
  return new Response(bytes, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': SOCIAL_CARD_CACHE_CONTROL,
    },
  })
}

class BoundedPngCache {
  private readonly entries = new Map<string, Uint8Array<ArrayBuffer>>()
  private totalBytes = 0
  private readonly maxEntries: number
  private readonly maxBytes: number

  constructor(maxEntries: number, maxBytes: number) {
    this.maxEntries = maxEntries
    this.maxBytes = maxBytes
  }

  get(key: string): Uint8Array<ArrayBuffer> | undefined {
    const value = this.entries.get(key)
    if (!value) return undefined
    // Refresh insertion order for LRU eviction.
    this.entries.delete(key)
    this.entries.set(key, value)
    return value
  }

  set(key: string, value: Uint8Array<ArrayBuffer>) {
    if (this.maxEntries <= 0 || value.byteLength > this.maxBytes) return
    const existing = this.entries.get(key)
    if (existing) {
      this.totalBytes -= existing.byteLength
      this.entries.delete(key)
    }
    this.entries.set(key, value)
    this.totalBytes += value.byteLength
    while (this.entries.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey === undefined) break
      const oldest = this.entries.get(oldestKey)
      this.entries.delete(oldestKey)
      if (oldest) this.totalBytes -= oldest.byteLength
    }
  }
}

export function createSocialCardHandler<TCard>({
  cards,
  render,
  maxEntries = DEFAULT_MAX_ENTRIES,
  maxBytes = DEFAULT_MAX_BYTES,
}: SocialCardHandlerOptions<TCard>) {
  const memoryCache = new BoundedPngCache(maxEntries, maxBytes)
  const inFlight = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()

  return async function socialCard(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const card = cards.get(url.pathname)
    if (!card) return new Response('Not found', { status: 404 })

    if (url.search || request.url.split('#')[0]!.includes('?')) {
      return new Response(null, {
        status: 308,
        headers: {
          Location: url.pathname,
          'Cache-Control': SOCIAL_CARD_CACHE_CONTROL,
        },
      })
    }

    const cachedMemory = memoryCache.get(url.pathname)
    if (cachedMemory) return pngResponse(cachedMemory)

    const existingFlight = inFlight.get(url.pathname)
    if (existingFlight) return pngResponse(await existingFlight)

    // The outer Worker owns the versioned edge key. Cache only within this isolate here.
    const renderPromise = render(card, url)
      .then((bytes) => {
        memoryCache.set(url.pathname, bytes)
        return bytes
      })
      .finally(() => {
        inFlight.delete(url.pathname)
      })

    inFlight.set(url.pathname, renderPromise)
    return pngResponse(await renderPromise)
  }
}
