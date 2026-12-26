import type { loadData } from '../generate'
import type { SemanticNode, SkipCause } from '@key-guides/model'
import { restoreEdges } from '@key-guides/layout'

export type Data = ReturnType<typeof loadData>
export type Menu = Extract<SemanticNode, { semanticKind: 'choice-menu' }>
export function indexGuide(data: Data) {
  const all = Object.values(data.cards)
  const menus = all.filter((c): c is Menu => c.semanticKind === 'choice-menu')
  const aliases = new Map<string, string>()
  for (const item of data.search) {
    aliases.set(item.id, item.id)
    for (const alias of item.aliases) {
      if (/^(#|Q)\d/.test(alias) && !aliases.has(alias)) aliases.set(alias, item.id)
    }
  }
  const byDay = new Map<number, Set<string>>()
  for (const { date, menus } of data.dates) {
    const day = Number(date.slice(3))
    const ids = new Set(menus)
    // Calendar sections own automatic day-entry checks. Inside routes the check
    // belongs to the decision leading into it, including any chained checks.
    for (const card of all) if (card.section === 'jan' + day && card.semanticKind === 'condition') ids.add(card.id)
    for (const id of ids) {
      const item = data.cards[id]!
      if (!('children' in item)) continue
      for (const child of item.children) {
        ids.add(child)
        const arm = data.cards[child]!
        if (!('next' in arm)) continue
        const target = data.cards[arm.next]!
        if (
          target.semanticKind === 'ending' ||
          (target.semanticKind === 'condition' && !target.section.startsWith('jan'))
        )
          ids.add(target.id)
      }
    }
    for (const card of all) if (card.semanticKind === 'event' && ids.has(card.owner)) ids.add(card.id)
    byDay.set(day, ids)
  }
  const exits = all
    .filter((c) => c.semanticKind === 'ending')
    .sort((a, b) => a.marker! - b.marker!)
    .map((c) => c.id)
  const eventGoals = Object.keys(data.planner.events).map((key) => 'event/' + key)
  const goals = [...exits, ...eventGoals]
  const skipById = new Map<string, SkipCause>()
  for (const cause of data.skipCauses) {
    const refs: SkipCause['refs'] = cause.refs.map(({ menu, pick, label: [zh, en, ja] }) => {
      const number = '#' + (data.cards[menu] as Menu).number + (pick === undefined ? '' : '.' + (pick + 1)) + ' · '
      return { menu, pick, label: [number + zh, number + en, number + ja] }
    })
    skipById.set(cause.id, { ...cause, refs })
  }
  const saveMenus = new Set(data.savePoints.map((point) => point.menu))
  return {
    ...data,
    aliases,
    goals,
    exits,
    eventGoals,
    menus,
    all,
    byDay,
    skipById,
    saveMenus,
    edges: restoreEdges(data.diagram),
  }
}
export type Guide = ReturnType<typeof indexGuide>
export function dayOf(guide: Guide, id: string) {
  return [...guide.byDay].find(([, ids]) => ids.has(id))?.[0]
}
export function resolveAlias(guide: Guide, hash: string) {
  const value = hash.replace(/^#/, '')
  return guide.aliases.get(value) ?? guide.aliases.get('#' + value)
}
