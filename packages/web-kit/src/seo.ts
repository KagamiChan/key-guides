import { DEFAULT_LANG, LANG_KEY, LANGS, localeSeparator, type Lang } from '@key-guides/core'
import { localeFontStylesheet, plexSansUrl } from './fonts/index.ts'
import { pageUrl, imagePath, markdownPath, type Site, type Page } from './pages.ts'
export * from './pages.ts'
export function pageHead(site: Site, page: Page, locale: Lang) {
  const key = LANG_KEY[locale],
    url = pageUrl(site, page, locale)
  const label = page.label[key],
    description = page.description[key],
    title = label + localeSeparator(locale) + site.name
  const home = site.origin + '/' + key + '/'
  const website = { '@type': 'WebSite', name: site.name, url: home, inLanguage: locale }
  const graph: object[] = [
    website,
    { '@type': 'WebPage', url, name: title, description, inLanguage: locale, isPartOf: website },
  ]
  if (page.section)
    graph.push({ '@type': 'Article', headline: label, description, mainEntityOfPage: url, inLanguage: locale })
  if (page.path !== '/')
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: site.name, item: home },
        { '@type': 'ListItem', position: 2, name: label, item: url },
      ],
    })
  const cjk = localeFontStylesheet(locale)
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      ...Object.entries({
        type: page.section ? 'article' : 'website',
        title,
        description,
        url,
        image: site.origin + imagePath(locale, page),
        'image:width': '1200',
        'image:height': '630',
        'image:type': 'image/png',
        site_name: site.name,
      }).map(([key, content]) => ({ property: 'og:' + key, content })),
    ],
    links: [
      { rel: 'canonical', href: url },
      ...[...LANGS, 'x-default' as const].map((hrefLang) => ({
        rel: 'alternate',
        hrefLang,
        href: pageUrl(site, page, hrefLang === 'x-default' ? DEFAULT_LANG : hrefLang),
      })),
      ...(page.section
        ? [{ rel: 'alternate', type: 'text/markdown', href: site.origin + markdownPath(locale, page.section) }]
        : []),
      ...[plexSansUrl, ...(cjk ? [cjk] : [])].map((href) => ({ rel: 'stylesheet', href })),
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c'),
      },
    ],
  }
}
