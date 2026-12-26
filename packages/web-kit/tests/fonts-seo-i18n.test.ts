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
test('generated locale modules consume the same inputs and select plurals concurrently', async () => {
  const signatures = await Promise.all(
    LANGS.map(async (locale) => {
      const module: Record<string, unknown> = await loadUi(locale)
      return Object.keys(module)
        .sort()
        .map((key) => {
          const used = new Set<string>()
          for (const count of [1, 2]) {
            const fixture = new Proxy(
              {},
              {
                get(_, name) {
                  used.add(String(name))
                  return count
                },
              },
            )
            const render = module[key] as (args: object) => string
            expect(render(fixture)).not.toBe(key)
          }
          return [key, [...used].sort()]
        })
    }),
  )
  expect(signatures[0]).toEqual(signatures[1])
  expect(signatures[1]).toEqual(signatures[2])
  const plural = (count: number) => m.ui_results({ count }, { locale: 'en' }).replace(String(count), '#')
  expect(plural(1)).not.toBe(plural(2))
  expect(plural(2)).toBe(plural(3))
  expect(new Set(LANGS.map((locale) => m.ui_search({}, { locale }))).size).toBe(3)
})
