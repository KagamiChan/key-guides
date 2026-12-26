import { air as policy, airRoots } from '@key-guides/air/policy'
import type { Bundle } from '@key-guides/compiler'
import type { Pick, SemanticNode } from '@key-guides/model'
import { plan, replay } from '@key-guides/planner'
import type { HistoryBit } from '@key-guides/ui'
import { storageKey as key } from '@key-guides/web-kit/client'
import type { PublicationManifest } from '@key-guides/web-kit/publication'
import raw from '../out/publication/manifest.json?raw'
import book from '../out/publication/guidebook.json?raw'
import type { Guidebook } from '../publish'
import type { Copy } from './i18n'
export const manifest: PublicationManifest = JSON.parse(raw)
export const {
  chapters,
  menus,
  goals,
  landings,
  events,
  warnings,
  manual,
  skipCauses,
  savePoints,
  achievements,
}: Guidebook = JSON.parse(book)
export const chapterFor = (id: string) => chapters.find((ch) => ch.sections.includes(manifest.nodeToSection[id]!))!
export const chapterOf = (card: { section: string }) => chapters.find((ch) => ch.sections.includes(card.section))!
export type Chapter = (typeof chapters)[number]

export function chapterName(ch: Chapter, t: Copy) {
  return ch.id === 'First Sky' ? t.sky : ch.id
}

export const goalKey = (id: string) => id.replace(/^event\//, '')
export const answerId = ([site, index]: Pick) => `${site}/${index}`
export function answerLabel([site, index]: Pick, t: Copy, cards: Record<string, SemanticNode>) {
  const menu = (cards[site] ?? landings[site])!
  if (menu.semanticKind !== 'choice-menu') throw Error(site)
  return `#${menu.number}.${index + 1}  ${(cards[answerId([site, index])] ?? landings[answerId([site, index])])!.title[t.locale]}`
}

export function warningText(t: Copy, warning?: { lose: string[]; risk: string[] }) {
  if (!warning) return ''
  const routes = (ids: string[]) => ids.map((id) => t.text(events.sections[id]!.title)).join(' / ')
  return [
    warning.lose.length && `${t.lose} · ${routes(warning.lose)}`,
    warning.risk.length && `${t.riskOf} · ${routes(warning.risk)}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const storageKey = key('air', 'progress')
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
  build: manifest.build,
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

export function historyLabel(t: Copy, progress: Progress, root: string) {
  const history = root.endsWith('/1') ? t.listened : t.declined
  return progress.heard === 'unknown' ? `${t.assuming} · ${history}` : history
}

export function menuNumber(id: string) {
  return menus.find((m) => m.id === id)?.number
}
export const count = (ch: Chapter) => menus.filter((menu) => chapterOf(menu) === ch).length
export function planning(planner: Bundle['planner']) {
  function roots(ch: Chapter, heard: HistoryBit) {
    if (ch.id === 'AIR') return airRoots(heard)
    return policy.roots.filter((root) => chapterFor(planner.rows[planner.roots[root]!]!.site) === ch)
  }

  function routePlan(ch: Chapter, progress: Progress) {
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
  function goalOptions(ch: Chapter) {
    return goals.filter((g) => {
      if (g.semanticKind === 'ending') return chapterOf(g) === ch
      return (
        ch.id === 'DREAM' ||
        (ch.id === 'AIR' && airRoots('unknown').some((root) => planner.prior[root]?.[goalKey(g.id)]))
      )
    })
  }

  function restore(json: string): Progress {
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

  return { planner, roots, routePlan, goalOptions, restore }
}
export type Planning = ReturnType<typeof planning>
export type RoutePlan = ReturnType<Planning['routePlan']>
