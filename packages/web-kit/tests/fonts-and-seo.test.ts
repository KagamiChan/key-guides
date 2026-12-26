import { expect, test } from 'vitest'
import { build } from 'vite'
import { buildPageMetadata } from '@key-guides/web-kit/seo'
import {
  llmsResponse,
  markdownResponse,
  markdownUrl,
  preferredLanguage,
  robotsResponse,
  rootRedirect,
  serveGuide,
  sitemapResponse,
} from '@key-guides/web-kit/discovery'
import { guideMdx, ibmPlexFontDisplaySwap } from '@key-guides/web-kit/vite'

test('editorial MDX supports tables and explicit links without autolinking bare contacts', async () => {
  const plugin = guideMdx()
  expect(plugin.enforce).toBe('pre')
  const compiled = await plugin.transform(
    '| Name |\n| --- |\n| Test |\n\nwww.example.org user@example.org [Guide](/en/guide/intro)',
    'article.mdx',
  )
  expect(compiled?.code).toContain('table')
  expect(compiled?.code).toContain('/en/guide/intro')
  expect(compiled?.code.match(/href:/g)).toHaveLength(1)
})

test('Vite emits independent Latin, SC and JP stylesheets with split WOFF2 assets', async () => {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [ibmPlexFontDisplaySwap()],
    build: {
      write: false,
      assetsInlineLimit: 0,
      rolldownOptions: {
        input: import.meta.dirname + '/../src/fonts/index.ts',
        preserveEntrySignatures: 'strict',
      },
    },
  })
  const bundle = Array.isArray(result) ? result[0]! : result
  if (!('output' in bundle)) throw Error('Unexpected watcher')
  const entry = bundle.output.find((file) => file.type === 'chunk')
  const { localeFontStylesheet, plexSansUrl }: typeof import('@key-guides/web-kit/fonts') = await import(
    /* @vite-ignore */ 'data:text/javascript;base64,' + Buffer.from(entry!.code).toString('base64')
  )
  for (const [url, name] of [
    [plexSansUrl, 'IBM Plex Sans'],
    [localeFontStylesheet('zh-CN'), 'IBM Plex Sans SC'],
    [localeFontStylesheet('ja'), 'IBM Plex Sans JP'],
  ] as const) {
    const file = bundle.output.find((file) => '/' + file.fileName === url)
    if (file?.type !== 'asset') throw Error('Missing CSS ' + url)
    const css = String(file.source)
    expect(css).toContain(name)
    expect(css).toContain('.woff2')
    expect(css).toContain('unicode-range')
    expect(css.match(/font-display:swap/g)?.length).toBe(css.match(/@font-face/g)?.length)
  }
  expect(localeFontStylesheet('en')).toBeNull()
}, 30000)

test('idempotent font-display injection in development and production', () => {
  const css = "@font-face {font-family:'IBM Plex Sans'}@font-face{font-family:'IBM Plex Sans SC';font-display:block;}"
  const plugin = ibmPlexFontDisplaySwap()
  const transform = plugin.transform as (code: string, id: string) => { code: string } | undefined
  const updated = transform(css, 'plex-sans.css')!.code
  expect(updated.match(/font-display:swap/g)).toHaveLength(1)
  expect(updated).toContain('font-display:block')
  expect(transform(updated, 'plex-sans.css')).toBeUndefined()
  expect(transform(css, 'other.css')).toBeUndefined()
  const asset = { type: 'asset', fileName: 'style.css', source: css }
  const emit = plugin.generateBundle as unknown as (opts: object, bundle: object) => void
  emit({}, { asset })
  expect(asset.source).toBe(updated)
})

const origin = 'https://guide.example'
const page = {
  origin,
  site: 'Guide',
  label: 'Day 1',
  description: 'Read </script>',
  lang: 'ja',
  path: '/guide/day1',
  section: 'day1',
} as const
const canonical = origin + '/ja/guide/day1'
test('builds TanStack head links and script-safe schema.org graphs', () => {
  const { meta, links, scripts } = buildPageMetadata(page)
  expect(meta).toContainEqual({ title: 'Day 1・Guide' })
  expect(links).toContainEqual({ rel: 'canonical', href: canonical })
  expect(links).toContainEqual({ rel: 'alternate', type: 'text/markdown', href: origin + '/ja/guide-markdown/day1' })
  expect(links.filter((link) => 'hrefLang' in link).map((link) => link.hrefLang)).toEqual([
    'zh-CN',
    'en',
    'ja',
    'x-default',
  ])
  expect(links.at(-1)?.href).toBe(origin + '/zh/guide/day1')
  expect(meta).toContainEqual({ property: 'og:image', content: origin + '/ja/og/guide/day1.png' })
  expect(meta).toContainEqual({ property: 'og:image:width', content: '1200' })
  expect(meta).toContainEqual({ property: 'og:image:height', content: '630' })
  expect(meta).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' })
  expect(scripts[0]!.children).not.toContain('</script>')
  expect(JSON.parse(scripts[0]!.children)['@graph']).toMatchObject([
    { '@type': 'Article', headline: 'Day 1', url: canonical },
    { '@type': 'BreadcrumbList', itemListElement: [{ position: 1 }, { position: 2, item: canonical }] },
  ])
  for (const [path, type] of [
    ['/', 'WebSite'],
    ['/about', 'WebPage'],
  ] as const) {
    const head = buildPageMetadata({ ...page, path, section: undefined })
    expect(JSON.parse(head.scripts[0]!.children)['@graph'][0]['@type']).toBe(type)
    expect(head.links).toContainEqual({ rel: 'describedby', type: 'text/plain', href: origin + '/llms.txt' })
  }
})

test('discovery documents contain absolute URLs, translations and XML escape sequences', async () => {
  const href = markdownUrl(origin, 'ja', 'day1')
  expect(await llmsResponse('Guide', 'Intro', [{ label: 'Day 1', href }]).text()).toContain(
    '# Guide\n\n> Intro\n\n## Guide\n\n- [Day 1](' + href + ')',
  )
  const xml = await sitemapResponse(origin, ['/', '/a&b']).text()
  expect(xml.match(/<loc>/g)).toHaveLength(6)
  expect(xml).toContain('hreflang="zh-CN"')
  expect(xml).toContain('hreflang="x-default"')
  expect(xml).toContain(origin + '/ja/a&amp;b')
  expect(await robotsResponse(origin).text()).toContain('Sitemap: ' + origin + '/sitemap.xml')
})

test('direct and negotiated Markdown agree, HTML preserves Vary', async () => {
  const options = {
    canonical,
    markdown: () => '# Day 1',
    html: () => new Response('HTML', { headers: { Vary: 'Accept-Encoding' } }),
  }
  const negotiated = await serveGuide(new Request(canonical, { headers: { Accept: 'text/markdown' } }), options)
  for (const response of [negotiated, markdownResponse(options.markdown(), canonical)]) {
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    expect(response.headers.get('vary')).toBe('Accept')
    expect(response.headers.get('link')).toContain(canonical)
    expect(await response.text()).toBe('# Day 1')
  }
  const html = await serveGuide(new Request(canonical), options)
  expect(html.headers.get('vary')).toBe('Accept-Encoding, Accept')
  expect(await html.text()).toBe('HTML')
})

test('negotiates a private root redirect by region and quality', () => {
  expect(preferredLanguage('de, en-GB;q=0.6, JA-jp;q=0.8')).toBe('ja')
  expect(preferredLanguage('en;q=0, fr')).toBe('zh-CN')
  const response = rootRedirect(new Request(origin + '/?view=chart', { headers: { 'Accept-Language': 'en-US' } }))
  expect(response.status).toBe(302)
  expect(response.headers.get('location')).toBe('/en/?view=chart')
  expect(response.headers.get('vary')).toBe('Accept-Language')
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})
