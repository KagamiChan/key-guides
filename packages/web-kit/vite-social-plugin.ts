import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { LANG_KEY, type Lang } from './src/language.ts'
import type { SocialCard } from './src/card.ts'
// @ts-expect-error subset-font ships no TypeScript declarations
import subsetFont from 'subset-font'
import type { Plugin } from 'vite'
const moduleId = 'virtual:social-cards'

export interface SocialCardsOptions {
  site: string
  cards: readonly {
    lang: Lang
    /** Unprefixed page path, e.g. "/", "/about" or "/guide/d18". */
    path: string
    category?: string
    title: string
    subtitle?: string
  }[]
}

interface PendingCard {
  key: string
  category: string
  title: string
  subtitle: string
  bodyFontKey: string
  bodyChars: string
  captionFontKey?: string
  captionChars?: string
}

function uniqueSortedChars(text: string) {
  return Array.from(new Set(text)).sort().join('')
}

function font(family: string, weight: string) {
  const suffix = family ? '-' + family.toLowerCase() : ''
  const path = 'node_modules/@ibm/plex-sans' + suffix + '/fonts/complete/woff/'
  return readFileSync(
    new URL(path + (family ? 'hinted/' : '') + 'IBMPlexSans' + family + '-' + weight + '.woff', import.meta.url),
  )
}

export function socialCards(options: SocialCardsOptions): Plugin {
  const subset: (source: Buffer, text: string, options: { targetFormat: 'woff' | 'sfnt' }) => Promise<Buffer> =
    subsetFont
  const assets = new Map<string, Buffer>()
  const cards = new Map<string, SocialCard>()

  // Plex ships only WOFF2 in split form. Produce exact WOFF1 subsets for
  // the allowlisted copy, outside the Worker.
  async function emitSubset(source: Buffer, text: string) {
    const bytes = await subset(source, text, { targetFormat: 'woff' })
    const file = 'og-fonts/' + createHash('sha256').update(bytes).digest('hex').slice(0, 16) + '.woff'
    assets.set(file, bytes)
    return '/' + file
  }

  async function generate() {
    const pending: PendingCard[] = []
    const fontSpecs = new Map<string, { family: string; weight: string }>()
    const unions = new Map<string, Set<string>>()

    function record(family: string, weight: string, text: string) {
      const fontKey = family + ':' + weight
      if (!fontSpecs.has(fontKey)) fontSpecs.set(fontKey, { family, weight })
      let chars = unions.get(fontKey)
      if (!chars) {
        chars = new Set<string>()
        unions.set(fontKey, chars)
      }
      for (const ch of text) chars.add(ch)
      return { fontKey, chars: uniqueSortedChars(text) }
    }

    for (const { lang, path, title, category = '', subtitle = '' } of options.cards) {
      const family = lang === 'zh-CN' ? 'SC' : lang === 'ja' ? 'JP' : ''
      const body = record(family, 'SemiBold', category + title)
      const caption = subtitle ? record(family, 'Regular', subtitle) : undefined
      pending.push({
        key: '/' + LANG_KEY[lang] + '/og' + (path === '/' ? '/home' : path) + '.png',
        category,
        title,
        subtitle,
        bodyFontKey: body.fontKey,
        bodyChars: body.chars,
        captionFontKey: caption?.fontKey,
        captionChars: caption?.chars,
      })
    }
    const brand = await emitSubset(font('', 'Light'), options.site)

    // Stage 1: pre-subset each full WOFF1 font once into a compact SFNT union buffer.
    const unionBuffers = new Map<string, Buffer>()
    for (const [fontKey, { family, weight }] of fontSpecs) {
      const unionText = Array.from(unions.get(fontKey)!).sort().join('')
      unionBuffers.set(fontKey, await subset(font(family, weight), unionText, { targetFormat: 'sfnt' }))
    }

    // Stage 2: subset each unique (fontKey, uniqueSortedChars) once from its SFNT union.
    const subsetPaths = new Map<string, string>()
    async function sliceFromUnion(fontKey: string, chars: string) {
      const cacheKey = fontKey + '\0' + chars
      const cached = subsetPaths.get(cacheKey)
      if (cached) return cached
      const path = await emitSubset(unionBuffers.get(fontKey)!, chars)
      subsetPaths.set(cacheKey, path)
      return path
    }

    for (const card of pending) {
      const body = await sliceFromUnion(card.bodyFontKey, card.bodyChars)
      const caption =
        card.captionFontKey && card.captionChars
          ? await sliceFromUnion(card.captionFontKey, card.captionChars)
          : undefined
      if (cards.has(card.key)) throw new Error('Duplicate card: ' + card.key)
      cards.set(card.key, {
        category: card.category,
        title: card.title,
        subtitle: card.subtitle,
        site: options.site,
        body,
        caption,
      })
    }

    return (
      'export const brand = ' + JSON.stringify(brand) + '; export default new Map(' + JSON.stringify([...cards]) + ')'
    )
  }

  let generated: Promise<string> | undefined
  return {
    name: 'social-cards',
    resolveId(id) {
      if (id === moduleId) return '\0' + id
    },
    load(id) {
      if (id === '\0' + moduleId) return (generated ??= generate())
    },
    async generateBundle() {
      if (this.environment.name !== 'client') return
      await (generated ??= generate())
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source })
    },
    configureServer(server) {
      server.middlewares.use('/og-fonts', (req, res, next) => {
        const bytes = assets.get('og-fonts/' + (req.url ?? '').replace(/^\//, ''))
        if (!bytes) return next()
        res.setHeader('Content-Type', 'font/woff')
        res.end(bytes)
      })
    },
  }
}
