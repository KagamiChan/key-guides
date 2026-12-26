import { serializeJsonLd } from './agent-http.ts'
import { localeSeparator, type Lang } from './language.ts'
import { languageAlternates, markdownUrl, pageUrl } from './pages.ts'

export interface PageMetadata {
  origin: string
  site: string
  lang: Lang
  /** Locale-independent path without query or fragment. */
  path: `/${string}`
  label: string
  description: string
  section?: string
  parents?: readonly { name: string; path: `/${string}` }[]
}

export function buildPageMetadata({
  origin,
  site,
  lang,
  path,
  label,
  description,
  section,
  parents = [],
}: PageMetadata) {
  const url = pageUrl(origin, lang, path)
  const home = path === '/'
  const title = (home ? [site, label] : [label, site]).join(localeSeparator(lang))
  const socialImage = pageUrl(origin, lang, '/og' + (home ? '/home' : path) + '.png')
  const social = new Intl.Locale(lang).maximize()
  const website = { '@type': 'WebSite', name: site, url: pageUrl(origin, lang, '/') }
  const page = { url, inLanguage: lang, description, image: socialImage }
  const graph: object[] = []
  if (home) graph.push({ ...website, ...page })
  else {
    graph.push({
      ...(section
        ? { '@type': 'Article', headline: label, mainEntityOfPage: url }
        : { '@type': 'WebPage', name: label }),
      ...page,
      isPartOf: website,
    })
    const crumbs = [{ name: site, path: '/' }, ...parents, { name: label, path }]
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map(({ name, path }, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name,
        item: pageUrl(origin, lang, path),
      })),
    })
  }
  return {
    scripts: [
      { type: 'application/ld+json', children: serializeJsonLd({ '@context': 'https://schema.org', '@graph': graph }) },
    ],
    meta: [
      { title },
      { name: 'description', content: description },
      { property: 'og:type', content: section ? 'article' : 'website' },
      { property: 'og:site_name', content: site },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:locale', content: social.language + '_' + social.region },
      { property: 'og:image', content: socialImage },
      { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: title },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      { name: 'twitter:image', content: socialImage },
      { name: 'twitter:image:alt', content: title },
    ],
    links: [
      { rel: 'canonical', href: url },
      section
        ? { rel: 'alternate', type: 'text/markdown', href: markdownUrl(origin, lang, section) }
        : { rel: 'describedby', type: 'text/plain', href: new URL('/llms.txt', origin).href },
      ...languageAlternates(origin, path).map((link) => ({ rel: 'alternate', ...link })),
    ],
  }
}
