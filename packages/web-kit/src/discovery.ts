import { CONTENT_SIGNAL, discoveryHeaders, estimateMarkdownTokens, prefersMarkdown } from './agent-http.ts'
import { LANGS } from './language.ts'
import { languageAlternates, pageUrl } from './pages.ts'
export { markdownUrl, pageUrl } from './pages.ts'
export { preferredLanguage, rootRedirect } from './request-language.ts'

function text(body: string, type = 'text/plain', headers: Record<string, string> = {}) {
  return new Response(body, {
    headers: { 'Content-Type': type + '; charset=utf-8', 'Content-Signal': CONTENT_SIGNAL, ...headers },
  })
}

export function markdownResponse(markdown: string, canonical: string) {
  return text(markdown, 'text/markdown', {
    ...discoveryHeaders({ href: canonical, rel: 'canonical', type: 'text/html' }),
    Vary: 'Accept',
    'X-Markdown-Tokens': String(estimateMarkdownTokens(markdown)),
  })
}

/** Use on the HTML route. The explicit Markdown route calls markdownResponse directly. */
export async function serveGuide(
  request: Request,
  options: {
    canonical: string
    markdown: () => string | Promise<string>
    html: () => Response | Promise<Response>
  },
) {
  if (prefersMarkdown(request.headers.get('accept')))
    return markdownResponse(await options.markdown(), options.canonical)
  const html = await options.html()
  const response = new Response(html.body, html)
  response.headers.append('Vary', 'Accept')
  return response
}

export function llmsResponse(site: string, description: string, links: readonly { label: string; href: string }[]) {
  return text(
    [
      '# ' + site,
      '',
      '> ' + description,
      '',
      '## Guide',
      '',
      ...links.map(({ label, href }) => '- [' + label + '](' + href + ')'),
      '',
    ].join('\n'),
  )
}

function xml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export function sitemapResponse(origin: string, paths: readonly string[]) {
  const urls = paths.flatMap((path) => {
    const alternates = languageAlternates(origin, path)
      .map(({ hrefLang, href }) => '<xhtml:link rel="alternate" hreflang="' + hrefLang + '" href="' + xml(href) + '"/>')
      .join('')
    return LANGS.map((lang) => '<url><loc>' + xml(pageUrl(origin, lang, path)) + '</loc>' + alternates + '</url>')
  })
  return text(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
      ...urls,
      '</urlset>',
      '',
    ].join('\n'),
    'application/xml',
  )
}

export function robotsResponse(origin: string) {
  return text('User-agent: *\nAllow: /\n\nSitemap: ' + new URL('/sitemap.xml', origin).href + '\n')
}
