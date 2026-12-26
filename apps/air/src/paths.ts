import { air } from '@key-guides/air/policy'
export const articles = ['about', 'buy', 'staff', 'timeline', 'achievements'] as const
export const paths = [
  '/',
  ...articles.map((page) => '/' + page),
  '/guide/intro',
  ...air.sections.map((id) => '/guide/' + id),
]
export function legacyPath(hash: string) {
  const match = /^#\/(zh|en|ja)(?:\/(.*))?$/.exec(hash)
  if (!match) return
  const home = '/' + match[1] + '/'
  const [page, part, ...rest] = (match[2] ?? '').split('/')
  const id = rest.join('/')
  const node = id ? 'node=' + encodeURIComponent(id) : ''
  if (page === 'intro') return home + 'guide/intro' + (part ? '?node=' + encodeURIComponent(part) : '')
  if (articles.some((slug) => slug === page)) return home + page + (node ? '?' + node : '')
  if (page && ['chart', 'read', 'guide', 'progress'].includes(page)) {
    const section = part && air.sections.includes(part) ? part : 'd18'
    return home + 'guide/' + section + '?view=' + (page === 'read' ? 'reading' : page) + (node ? '&' + node : '')
  }
  return home
}
