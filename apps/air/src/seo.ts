import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestUrl } from '@tanstack/react-start/server'
import { buildPageMetadata } from '@key-guides/web-kit/seo'
import type { Lang } from '@key-guides/web-kit/i18n'
import { translate } from './i18n'
import type { articles } from './paths'
const origin = createIsomorphicFn()
  .server(() => getRequestUrl().origin)
  .client(() => location.origin)
export function metadata(
  lang: Lang,
  page: (typeof articles)[number] | 'home' | 'intro' | 'guide',
  section?: string,
  title?: string,
) {
  const t = translate(lang)
  const path = page === 'home' ? '/' : page === 'intro' ? '/guide/intro' : section ? '/guide/' + section : '/' + page
  const label = title ?? (page === 'home' ? t.title : t[page])
  return buildPageMetadata({
    origin: origin(),
    site: 'AIR',
    lang,
    path: path as `/${string}`,
    label,
    description: ['AIR', ...(page === 'home' ? [] : [t.title]), label, t.access].join(' · '),
    section,
  })
}
