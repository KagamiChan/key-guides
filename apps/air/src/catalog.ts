import { airRoots } from '@key-guides/air/policy'
import type { Bundle } from '@key-guides/compiler'
import type { Pick, SemanticNode } from '@key-guides/model'
import { opportunities, plan, replay } from '@key-guides/planner'
import type { HistoryBit } from '@key-guides/ui'
import raw from '../out/air.json?raw'
import book from '../out/guidebook.json?raw'
import type { Guidebook } from '../generate'
import type { Copy } from './copy'

export const { cards, chapters, diagram, planner, details, policy }: Omit<Bundle, 'reading' | 'search'> =
  JSON.parse(raw)
export const { skipCauses, savePoints, achievements, editorial, buyingGuide }: Guidebook = JSON.parse(book)
export const all = Object.values(cards)
export const goals = all.filter((c) => c.semanticKind === 'ending' || c.semanticKind === 'event')
export const warnings = opportunities(planner)
export const chapterOf = (card: SemanticNode) => chapters.find((ch) => ch.sections.includes(card.section))!
export type Chapter = (typeof chapters)[number]

export function chapterName(ch: Chapter, t: Copy) {
  return ch.id === 'First Sky' ? t.sky : ch.id
}

export function roots(ch: Chapter, heard: HistoryBit) {
  if (ch.id === 'AIR') return airRoots(heard)
  return policy.roots.filter((root) => chapterOf(cards[planner.rows[planner.roots[root]!]!.site]!) === ch)
}

export const goalKey = (id: string) => id.replace(/^event\//, '')
export const answerId = ([site, index]: Pick) => `${site}/${index}`
export function answerLabel([site, index]: Pick, t: Copy) {
  const menu = cards[site]!
  if (menu.semanticKind !== 'choice-menu') throw Error(site)
  return `#${menu.number}.${index + 1}  ${cards[answerId([site, index])]!.title[t.locale]}`
}

export function warningText(t: Copy, warning?: { lose: string[]; risk: string[] }) {
  if (!warning) return ''
  const routes = (ids: string[]) => ids.map((id) => t.text(details.events.sections[id]!.title)).join(' / ')
  return [
    warning.lose.length && `${t.lose} · ${routes(warning.lose)}`,
    warning.risk.length && `${t.riskOf} · ${routes(warning.risk)}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const storageKey = 'key-guide.air.progress.v1'
export interface Progress {
  build: number
  heard: HistoryBit
  spoilers: boolean
  goals: Record<string, string>
  visits: Record<string, Pick[]>
  completed: string[]
  achievements: string[]
}
export const initial: Progress = {
  build: planner.build,
  heard: 'unknown',
  spoilers: false,
  goals: {},
  visits: {},
  completed: [],
  achievements: [],
}

export type Edit =
  | { spoilers: boolean }
  | { heard: HistoryBit }
  | { chapter: string; goal: string }
  | { chapter: string; log: Pick[] }
  | { list: 'completed' | 'achievements'; id: string; checked: boolean }

export function applyEdit(latest: Progress, displayed: Progress, edit: Edit): Progress | undefined {
  if ('list' in edit) {
    const items = new Set(latest[edit.list])
    if (edit.checked) items.add(edit.id)
    else items.delete(edit.id)
    return { ...latest, [edit.list]: [...items] }
  }
  if ('goal' in edit) return { ...latest, goals: { ...latest.goals, [edit.chapter]: edit.goal } }
  if ('log' in edit) {
    const { chapter, log } = edit
    // The answer or rewind was chosen against the menu displayed in this tab.
    if (
      JSON.stringify(latest.visits[chapter] ?? []) !== JSON.stringify(displayed.visits[chapter] ?? []) ||
      (chapter === 'AIR' && latest.heard !== displayed.heard)
    )
      return
    return { ...latest, visits: { ...latest.visits, [chapter]: log } }
  }
  return { ...latest, ...edit }
}

export function routePlan(ch: Chapter, progress: Progress) {
  const goal = progress.goals[ch.id]
  const visits = progress.visits[ch.id] ?? []
  const run = replay(planner, roots(ch, progress.heard), visits)
  const paths = goal ? plan(planner, run, goalKey(goal)) : []
  const first = paths.find((p) => p.keep === visits.length) ?? paths.find((p) => p.result)
  const live = first?.keep === visits.length ? first.result : undefined
  const picks = live?.witness.slice(0, live.eventDoneAt) ?? []
  const either =
    paths.length === 2 &&
    paths.every(
      (p) =>
        p.keep === visits.length &&
        p.result &&
        p.result.eventDoneAt !== 0 &&
        p.result.witness[0] &&
        picks[0] &&
        answerId(p.result.witness[0]) === answerId(picks[0]),
    )
  const unresolved = ch.id === 'AIR' && progress.heard === 'unknown'
  const needsStory =
    ch.id === 'AIR' &&
    !!goal &&
    progress.heard !== 1 &&
    !!planner.prior['seen163/1']?.[goalKey(goal)] &&
    !planner.prior['seen163/0']?.[goalKey(goal)]
  const preview = unresolved && !!first && !either && live?.eventDoneAt !== 0
  const recommendation = preview ? undefined : picks[0]
  return { ch, goal, visits, run, paths, first, live, picks, either, needsStory, preview, recommendation }
}
export type RoutePlan = ReturnType<typeof routePlan>

export function historyLabel(t: Copy, progress: Progress, root: string) {
  const history = root.endsWith('/1') ? t.listened : t.declined
  return progress.heard === 'unknown' ? `${t.assuming} · ${history}` : history
}

export function menuNumber(id: string) {
  const card = cards[id]!
  return card.semanticKind === 'choice-menu' ? card.number : undefined
}

export function goalOptions(ch: Chapter) {
  return goals.filter((g) => {
    if (g.semanticKind === 'ending') return chapterOf(g) === ch
    return (
      ch.id === 'DREAM' || (ch.id === 'AIR' && airRoots('unknown').some((root) => planner.prior[root]?.[goalKey(g.id)]))
    )
  })
}

export function restore(json: string): Progress {
  const p = JSON.parse(json) as Progress
  if (
    p.build !== planner.build ||
    ![0, 1, 'unknown'].includes(p.heard) ||
    typeof p.spoilers !== 'boolean' ||
    !Array.isArray(p.completed) ||
    !p.completed.every((id) => goals.some((g) => g.id === id))
  )
    throw Error('Invalid progress')
  const { achievements: checked = [] } = p
  if (!Array.isArray(checked) || !checked.every((id) => achievements.some((a) => a.id === id)))
    throw Error('Invalid achievements')
  const clean: Progress = {
    ...initial,
    heard: p.heard,
    spoilers: p.spoilers,
    completed: p.completed,
    achievements: checked,
    goals: {},
    visits: {},
  }
  for (const ch of chapters) {
    const picks = p.visits[ch.id] ?? []
    const goal = p.goals[ch.id]
    if (
      !Array.isArray(picks) ||
      !picks.every((x) => Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && Number.isInteger(x[1])) ||
      replay(planner, roots(ch, 'unknown'), picks).conflict !== undefined ||
      (goal !== undefined && !goalOptions(ch).some((g) => g.id === goal))
    )
      throw Error('Invalid chapter log')
    if (goal) clean.goals[ch.id] = goal
    clean.visits[ch.id] = picks
  }
  return clean
}
