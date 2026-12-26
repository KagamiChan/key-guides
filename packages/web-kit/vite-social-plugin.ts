import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { LANG_KEY, LANGS } from '@key-guides/core'
import type { Plugin } from 'vite'
// @ts-expect-error subset-font does not provide declarations
import subsetFont from 'subset-font'
import { imagePath, type Site } from './src/pages.ts'
import type { SocialCard, Motif } from './src/social-card.server.tsx'

const unique = (text: string) => [...new Set(text)].sort().join('')
export async function socialAssets(site: Site, motif: Motif) {
  const assets = new Map<string, Buffer>()
  const cards = new Map<string, SocialCard>()
  for (const locale of LANGS) {
    const family = locale === 'zh-CN' ? 'SC' : locale === 'ja' ? 'JP' : ''
    const path =
      'node_modules/@ibm/plex-sans' +
      (family ? '-' + family.toLowerCase() : '') +
      '/fonts/complete/woff/' +
      (family ? 'hinted/' : '') +
      'IBMPlexSans' +
      family +
      '-SemiBold.woff'
    const source = readFileSync(new URL(path, import.meta.url))
    const chars = unique(site.name + site.pages.map((p) => p.label[LANG_KEY[locale]]).join(''))
    const union: Buffer = await subsetFont(source, chars, { targetFormat: 'sfnt' })
    const subsets = new Map<string, string>()
    for (const page of site.pages) {
      const title = page.label[LANG_KEY[locale]]
      const key = unique(site.name + title)
      let font = subsets.get(key)
      if (!font) {
        const bytes: Buffer = await subsetFont(union, key, { targetFormat: 'woff' })
        font = '/og-fonts/' + createHash('sha256').update(bytes).digest('hex').slice(0, 16) + '.woff'
        assets.set(font, bytes)
        subsets.set(key, font)
      }
      cards.set(imagePath(locale, page), { brand: site.name, title, font, motif })
    }
  }
  return { assets, cards }
}
export function socialCards(site: Site, motif: Motif): Plugin {
  let pending: ReturnType<typeof socialAssets> | undefined
  const generate = () => (pending ??= socialAssets(site, motif))
  const name = 'virtual:social-cards'
  return {
    name,
    resolveId(id) {
      if (id === name) return '\0' + name
    },
    async load(id) {
      if (id === '\0' + name) return 'export default new Map(' + JSON.stringify([...(await generate()).cards]) + ')'
    },
    async generateBundle() {
      if (this.environment.name === 'client')
        for (const [file, source] of (await generate()).assets)
          this.emitFile({ type: 'asset', fileName: file.slice(1), source })
    },
    configureServer(server) {
      server.middlewares.use('/og-fonts', async (req, res, next) => {
        const bytes = (await generate()).assets.get('/og-fonts' + req.url)
        if (!bytes) return next()
        res.setHeader('Content-Type', 'font/woff')
        res.end(bytes)
      })
    },
  }
}
