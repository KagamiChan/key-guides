import type { EditorialPageProps, Locale } from './types'

type Editorial = EditorialPageProps['editorial']
export type Edition = Editorial['editions'][number]
export type TimelineCategory = Editorial['timeline'][number]['tag']
export const filters = ['all', 'games', 'pc', 'console', 'anime', 'steam', 'media'] as const
export type TimelineFilter = (typeof filters)[number]

export function category(tag: TimelineCategory) {
  return tag === 'game' ? 'pc' : tag === 'release' ? 'steam' : tag
}

export function filterTimeline(entries: Editorial['timeline'], filter: TimelineFilter) {
  if (filter === 'all') return entries
  return entries.filter(({ tag }) => {
    const group = category(tag)
    return filter === 'games' ? group === 'pc' || group === 'console' || group === 'steam' : group === filter
  })
}

export function timelineDate(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    year: 'numeric',
    month: date.length >= 7 ? 'long' : undefined,
    day: date.length === 10 ? 'numeric' : undefined,
  }).format(new Date(date))
}

export function translate(locale: Locale) {
  const index = ({ zh: 0, en: 1, ja: 2 } as const)[locale]
  return (copy: readonly [string, string, string]) => copy[index]
}
