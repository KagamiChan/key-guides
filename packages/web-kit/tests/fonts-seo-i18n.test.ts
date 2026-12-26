import { readFileSync } from 'node:fs'
import { LANGS } from '@key-guides/core'
import { expect, test } from 'vitest'
import { pageHead } from '../src/seo.ts'
import { loadUi, m } from '../src/i18n.ts'
import { plexSansUrl, plexScUrl, plexJpUrl } from '../src/fonts/index.ts'
import { ibmPlexFontDisplaySwap } from '../vite-font-plugin.ts'
import { build } from 'vite'

test('locale heads isolate CJK faces and serialize safe canonical structured data', () => {
  const label = { zh: '章节', ja: '章', en: '</script>' }
  const page = { path: '/guide/a', section: 'a', label, description: label }
  const site = { origin: 'https://demo.test', name: 'Kanon', pages: [page] }
  expect(new Set([plexSansUrl, plexScUrl, plexJpUrl]).size).toBe(3)
  for (const locale of LANGS) {
    const head = pageHead(site, page, locale)
    const fonts = head.links.filter((l) => l.rel === 'stylesheet').map((l) => l.href)
    expect(fonts).toEqual([plexSansUrl, ...(locale === 'en' ? [] : [locale === 'ja' ? plexJpUrl : plexScUrl])])
    expect(head.links.filter((l) => 'hrefLang' in l).map((l) => l.hrefLang)).toEqual([...LANGS, 'x-default'])
    expect(head.links.find((l) => l.rel === 'canonical')?.href).toContain(
      locale === 'zh-CN' ? '/zh/' : '/' + locale + '/',
    )
    expect(head.scripts[0].children).not.toContain('</script>')
    expect(JSON.parse(head.scripts[0].children)['@graph'].map((v: Record<string, string>) => v['@type'])).toEqual([
      'WebSite',
      'WebPage',
      'Article',
      'BreadcrumbList',
    ])
  }
})
test('the emitted Latin stylesheet uses swap for every face', async () => {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [ibmPlexFontDisplaySwap()],
    build: { write: false, rollupOptions: { input: import.meta.dirname + '/../src/fonts/plex-sans.css' } },
  })
  if (!('output' in output)) throw Error('Missing output')
  const css = output.output.find((f) => f.type === 'asset' && f.fileName.endsWith('.css'))
  if (css?.type !== 'asset') throw Error('Missing CSS')
  const faces = String(css.source).match(/@font-face\s*\{[^}]*\}/g)!
  expect(faces.length).toBeGreaterThan(5)
  for (const face of faces) expect(face).toMatch(/font-display:\s*swap/)
})
test('locale modules agree on keys and inputs under concurrent rendering', async () => {
  const signatures = await Promise.all(
    LANGS.map(async (locale) => {
      await loadUi(locale)
      const catalog = JSON.parse(readFileSync(new URL('../messages/' + locale + '.json', import.meta.url), 'utf8'))
      return Object.entries(catalog)
        .map(([key, v]) => [key, [...new Set(JSON.stringify(v).match(/\{\w+\}/g))].sort()])
        .sort()
    }),
  )
  expect(signatures[0]).toEqual(signatures[1])
  expect(signatures[1]).toEqual(signatures[2])
  expect(m.ui_results({ count: 1 }, { locale: 'en' })).toBe('1 result')
  expect(m.ui_results({ count: 2 }, { locale: 'en' })).toBe('2 results')
  expect(new Set(LANGS.map((locale) => m.ui_search({}, { locale }))).size).toBe(3)
})
