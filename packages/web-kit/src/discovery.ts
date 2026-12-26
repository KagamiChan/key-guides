import { LANGS, LANG_KEY, type Lang } from '@key-guides/core'
import { pageUrl, markdownPath, type Site } from './pages.ts'
import { prefersMarkdown } from './agent-http.ts'
import { loadUi } from './i18n.ts'
export type Markdown = (locale: Lang, section: string) => Promise<string>
export function discovery(site: Site, markdown: Markdown) {
  const pages = LANGS.flatMap((locale) =>
    site.pages.map((page) => ({ locale, page, url: pageUrl(site, page, locale) })),
  )
  const guides = pages.flatMap(({ page, locale, url }) =>
    page.section ? [{ locale, page, url, section: page.section, md: markdownPath(locale, page.section) }] : [],
  )
  function text(body: string, type = 'text/plain') {
    return new Response(body, { headers: { 'Content-Type': type + '; charset=utf-8' } })
  }
  return async (request: Request) => {
    const path = new URL(request.url).pathname
    if (path === '/robots.txt') return text('User-agent: *\nAllow: /\nSitemap: ' + site.origin + '/sitemap.xml\n')
    if (path === '/sitemap.xml')
      return text(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          pages
            .map(({ url }) => '<url><loc>' + url.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</loc></url>')
            .join('') +
          '</urlset>',
        'application/xml',
      )
    if (path === '/llms.txt')
      return text(
        '# ' +
          site.name +
          '\n\n' +
          guides
            .map(
              ({ page, locale, md }) =>
                '- [' + page.label[LANG_KEY[locale]] + ' (' + locale + ')](' + site.origin + md + ')',
            )
            .join('\n') +
          '\n',
      )
    const guide = guides.find((g) => g.md === path || g.url === site.origin + path)
    if (!guide) return /^\/[^/]+\/guide-markdown\//.test(path) ? new Response(null, { status: 404 }) : undefined
    if (path !== guide.md && !prefersMarkdown(request.headers.get('accept'))) return
    await loadUi(guide.locale)
    const response = text(await markdown(guide.locale, guide.section), 'text/markdown')
    response.headers.set('Link', '<' + guide.url + '>; rel="canonical"')
    response.headers.set('Vary', 'Accept')
    return response
  }
}
