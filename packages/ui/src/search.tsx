import { translate } from './guidebook'
import { messages } from './messages'
import type { GuideNode, Localized, SavePointsDialogProps } from './types'

const categories = ['all', 'menus', 'events', 'endings', 'guide'] as const
export type SearchCategory = (typeof categories)[number]
const labels = {
  all: ['全部', 'All', 'すべて'],
  menus: ['选择', 'Menus', '選択肢'],
  events: ['事件', 'Events', 'イベント'],
  endings: ['结局', 'Endings', 'エンディング'],
  guide: ['攻略', 'Guide', '攻略'],
} as const

export function filterSearch<T extends { id: string }>(
  hits: readonly T[],
  nodes: ReadonlyMap<string, GuideNode>,
  category: SearchCategory,
) {
  const counts = { all: hits.length, menus: 0, events: 0, endings: 0, guide: 0 }
  const results = hits.filter(({ id }) => {
    const kind = nodes.get(id)?.kind
    const group =
      kind === 'choice-menu' || kind === 'choice-option'
        ? 'menus'
        : kind === 'event'
          ? 'events'
          : kind === 'ending'
            ? 'endings'
            : 'guide'
    counts[group]++
    return category === 'all' || category === group
  })
  return { counts, results }
}

export function SearchFilters({
  locale,
  category,
  counts,
  onChange,
}: Localized & {
  category: SearchCategory
  counts: Record<SearchCategory, number>
  onChange: (category: SearchCategory) => void
}) {
  const t = translate(locale)
  return (
    <>
      <div
        className="kg-search-filters"
        role="group"
        aria-label={t(['搜索分类', 'Search categories', '検索カテゴリー'])}
      >
        {categories.map((key) => (
          <button
            type="button"
            className="kg-chip"
            key={key}
            aria-pressed={category === key}
            onClick={() => onChange(key)}
          >
            {t(labels[key])} <span>{counts[key]}</span>
          </button>
        ))}
      </div>
      {counts.all > 0 && counts[category] === 0 && (
        <button type="button" className="kg-link kg-search-all" onClick={() => onChange('all')}>
          {t([`显示全部 ${counts.all} 条`, `Show all ${counts.all}`, `全${counts.all}件を表示`])}
        </button>
      )}
    </>
  )
}

export type GuideHit = { id: string; title: string; match: string } & ({ page: string } | { menu: string })

// These results lead to a guide page or a save point's menu, without changing the ranked card index.
export function guideMatches({
  locale,
  savePoints,
  spoilers,
  menuNumber,
  pages,
  query,
  fold,
}: Localized & {
  savePoints: SavePointsDialogProps['savePoints']
  spoilers: boolean
  menuNumber: (id: string) => number | undefined
  pages: readonly { page: string; title: string; fields?: readonly string[] }[]
  query: string
  fold: (text: string) => string
}) {
  const term = fold(query.trim()).toLowerCase()
  const hits: GuideHit[] = []
  if (!term) return hits
  const t = translate(locale)
  function add(target: { page: string } | { menu: string }, title: string, fields: readonly string[] = []) {
    const match = [title, ...fields].find((field) => fold(field).toLowerCase().includes(term))
    const id = 'page' in target ? 'page/' + target.page : 'save/' + target.menu
    if (match) hits.push({ id, title, match, ...target })
  }
  for (const { page, title, fields } of pages) add({ page }, title, fields)
  for (const point of savePoints) {
    const number = '#' + menuNumber(point.menu)
    if (/^#\d/.test(term) && term !== number) continue
    const label = messages[locale].savePoint + ' · ' + t(point.date) + ' · ' + number
    const fields = spoilers ? [...point.title, ...point.purpose] : []
    add({ menu: point.menu }, label, [messages[locale].savePoints, ...fields])
  }
  return hits
}
