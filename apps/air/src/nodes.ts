import type { Bundle } from '@key-guides/compiler'
import type { Predicate, SemanticNode } from '@key-guides/model'
import index from '../out/search.json?raw'
import { replay } from '@key-guides/planner'
import type { Badge, GuideNode } from '@key-guides/ui'
import {
  achievements,
  all,
  answerId,
  answerLabel,
  cards,
  chapterOf,
  chapters,
  details,
  goalKey,
  goals,
  planner,
  roots,
  savePoints,
  skipCauses,
  warnings,
  warningText,
  type Progress,
  type RoutePlan,
} from './catalog'
import { menuCues, type Copy } from './copy'

const saves = new Set(savePoints.map((point) => point.menu))
export const causes = new Map(skipCauses.map((cause) => [cause.id, cause]))

export function basis(test: Predicate, t: Copy): string {
  switch (test[0]) {
    case 'picked':
    case 'carried':
      return (test[0] === 'carried' ? 'DREAM · ' : '') + answerLabel([test[1], test[2]], t)
    case 'and':
    case 'or': {
      const [op, ...parts] = test
      return '(' + parts.map((term) => basis(term, t)).join(` ${t[op]} `) + ')'
    }
    case 'not':
      return `${t.not} (${basis(test[1], t)})`
    default:
      throw Error('Unexpected AIR predicate: ' + test[0])
  }
}

function title(card: SemanticNode, t: Copy, spoilers: boolean) {
  const label = card.title[t.locale]
  switch (card.semanticKind) {
    case 'choice-menu':
      return `#${card.number} · ${card.date}  ${label}`
    case 'event':
    case 'ending': {
      if (card.section === 'extra') return spoilers ? t.skyEnding : t.sky + ' · ' + t.ending
      if (card.section === 'summer' && !spoilers) return `SUMMER · ${t.ending}`
      if (spoilers) return label
      const siblings = goals.filter((g) => g.semanticKind === card.semanticKind && g.section === card.section)
      const name = card.semanticKind === 'event' ? t.event : t.exit
      return `${name} ${siblings.indexOf(card) + 1} · ${t.text(details.events.sections[card.section]!.title)}`
    }
    default:
      return label
  }
}

export function sourceOf(card: SemanticNode) {
  if (card.semanticKind === 'event') return [answerId([card.owner, card.source.index]), card.guard]
  return [card.id]
}

function listeningResult(progress: Progress) {
  return progress.heard === 'unknown' ? undefined : progress.heard === 1
}

export function buildNodes(t: Copy, progress: Progress, route?: RoutePlan) {
  // Under unknown history, keep only obligations shared by both plans and their common next pick.
  const suggested = new Set(route?.preview ? [] : route?.picks.map(answerId))
  if (route?.either) {
    for (const { result } of route.paths) {
      const required = new Set(result!.required.map(answerId))
      for (const id of suggested) if (!required.has(id)) suggested.delete(id)
    }
  }
  const required = new Set(route?.live?.required.filter((pick) => suggested.has(answerId(pick))).map(([site]) => site))
  if (route?.recommendation) suggested.add(answerId(route.recommendation))
  const skipCause = (id: string) => (progress.spoilers ? causes.get(id) : undefined)
  const { spoilers } = progress
  const visited = new Set(progress.completed)
  const checks = new Map<string, Set<boolean>>()
  for (const ch of chapters) {
    const visits = progress.visits[ch.id] ?? []
    const run = replay(planner, roots(ch, progress.heard), visits)
    for (const pick of visits.slice(0, run.conflict)) {
      visited.add(pick[0])
      visited.add(answerId(pick))
    }
    for (const ctx of run.contexts)
      for (const check of ctx.checks) {
        const values = checks.get(check.gate) ?? new Set()
        values.add(check.passed)
        checks.set(check.gate, values)
      }
  }
  const dest = (id: string) => ({ id, label: title(cards[id]!, t, spoilers) })
  const nodes = new Map<string, GuideNode>()
  for (const c of all) {
    const { id, semanticKind: kind } = c
    const section = c.section === 'extra' ? t.sky : t.text(details.events.sections[c.section]!.title)
    const badges: Badge[] = visited.has(id) ? ['visited'] : []
    const base = { id, title: title(c, t, spoilers), badges, chapter: section }
    switch (kind) {
      case 'choice-menu': {
        const note = details.notes[id]!
        const prompt = t.text(details.anchors[id]!.prompt)
        const cue = menuCues[c.number]
        const distinct = new Set(c.children.map((child) => cards[child]!.title[t.locale])).size > 1
        nodes.set(id, {
          ...base,
          kind,
          hasSavePoint: saves.has(id),
          skipCause: skipCause(id),
          options: c.children.map((child, index) => ({ ...dest(child), index })),
          note: {
            title: cue ? [prompt, t.text(cue)].filter(Boolean).join(' · ') : prompt,
            outcome: spoilers ? t.text(note.outcome ?? note.summary) : t.hide,
            hint: spoilers && note.outcome && distinct ? t.text(note.summary) : undefined,
          },
        })
        break
      }
      case 'choice-option': {
        const index = c.source.index
        const warning = warnings[c.owner]?.[index]
        const planned = route?.live && chapterOf(c) === route.ch
        if (planned) {
          if (suggested.has(id)) badges.push(required.has(c.owner) ? 'required' : 'free')
          else if (required.has(c.owner)) badges.push('trap')
        } else if (spoilers) {
          if (warning?.lose.length) badges.push('trap')
          if (warning?.risk.length) badges.push('risk')
        }
        const events = goals.filter(
          (g) => g.semanticKind === 'event' && g.owner === c.owner && g.source.index === index,
        )
        nodes.set(id, {
          ...base,
          kind,
          index,
          menu: dest(c.owner),
          impacts: [dest(c.next), ...events.map((g) => dest(g.id))],
          note: {
            outcome: spoilers ? t.text(details.notes[c.owner]!.options[index]!) : t.hide,
            caution: spoilers ? warningText(t, warning) : undefined,
          },
        })
        break
      }
      case 'condition': {
        const results = checks.get(id)
        const known =
          c.basis[0] === 'carried' ? listeningResult(progress) : results?.size === 1 ? results.has(true) : undefined
        const branches = c.children.map((child) => {
          const arm = cards[child]!
          if (arm.semanticKind !== 'condition-branch') throw Error(child)
          return { id: child, label: `${dest(child).label} → ${dest(arm.next).label}` }
        })
        if (results) badges.push('visited')
        if (known === undefined) badges.push('unknown')
        else if (c.basis[0] === 'carried') {
          const branch = cards[c.children[known ? 0 : 1]!]!
          if (branch.semanticKind !== 'condition-branch') throw Error(id)
          const next = cards[branch.next]!
          if (next.semanticKind === 'choice-menu') base.title += ` · ${known ? t.yes : t.no} → #${next.number}`
        }
        const requirements = c.basis[0] === 'and' ? (c.basis.slice(1) as Predicate[]) : [c.basis]
        nodes.set(id, {
          ...base,
          kind,
          skipCause: skipCause(id),
          checks: requirements.map((test) => basis(test, t)),
          branches,
          result: known === undefined ? `${t.unknown} · ${t.conditionHint}` : branches[known ? 0 : 1]!.label,
        })
        break
      }
      case 'condition-branch': {
        const condition = cards[c.owner]!
        if (condition.semanticKind !== 'condition') throw Error(id)
        const result = `${base.title} → ${dest(c.next).label}`
        if (condition.basis[0] === 'carried') {
          const next = cards[c.next]!
          if (next.semanticKind === 'choice-menu') base.title += ` → #${next.number}`
        }
        const results = checks.get(c.owner)
        const selected =
          condition.basis[0] === 'carried'
            ? listeningResult(progress)
            : results?.size === 1
              ? results.has(true)
              : undefined
        if (selected === c.passed) badges.push('selectedPath')
        nodes.set(id, { ...base, kind, condition: dest(c.owner), result })
        break
      }
      case 'ending': {
        const retry =
          c.section === 'extra'
            ? t.replaySky
            : c.section === 'summer'
              ? t.replaySummer
              : t.text(details.events.terminals[id]!.retry)
        nodes.set(id, {
          ...base,
          kind,
          summary: spoilers || c.section === 'extra' || c.section === 'summer' ? retry : t.hide,
        })
        break
      }
      case 'event': {
        const event = details.events.events[goalKey(id)]!
        nodes.set(id, {
          ...base,
          kind,
          description: spoilers ? t.text(event.hint) : t.hide,
          next: event.visit ? dest(event.visit) : undefined,
          note: spoilers && event.outcome ? { outcome: t.text(event.outcome) } : undefined,
        })
        break
      }
    }
  }
  return nodes
}

const search: Bundle['search'] = JSON.parse(index)
for (const achievement of achievements) {
  const item = search.find((row) => row.id === achievement.exitId)
  if (item) item.aliases.push(...achievement.title)
}
export const foldSearch = (s: string) => s.normalize('NFKC').toLowerCase()
const normalize = (s: string) => foldSearch(s).trim()
const entries = search.map((item) => {
  const fields = [...item.zh, ...item.en, ...item.ja]
  const text = [...fields, ...item.aliases].map(normalize)
  return { id: item.id, fields, text, combined: text.join(' ') }
})

interface Hit {
  id: string
  excerpt?: string
  routeMatch?: boolean
}

export function overviewMatch(query: string) {
  const key = normalize(query)
  return chapters.find(
    (ch) =>
      (ch.id === 'SUMMER' || ch.id === 'First Sky') && [ch.id, ...ch.aliases].some((alias) => normalize(alias) === key),
  )
}

export function matches(query: string): Hit[] {
  if (!query.trim()) return []
  const key = normalize(query)
  const date = /^(?:(july|august)\s+|(\d{1,2})[-/月])(\d{1,2})日?$/.exec(key)
  if (date) {
    const month = date[1] ? (date[1] === 'july' ? 7 : 8) : Number(date[2])
    const day = [month, Number(date[3])].map((n) => String(n).padStart(2, '0')).join('-')
    return search.filter(({ id }) => {
      const card = cards[id]!
      return card.semanticKind === 'choice-menu' && card.date === day
    })
  }
  const words = key.split(/\s+/)
  const hits = []
  for (const { id, fields, text, combined } of entries) {
    if (!words.every((word) => (/^#\d+(?:\.\d+)?$/.test(word) ? text.includes(word) : combined.includes(word))))
      continue
    const card = cards[id]!
    const exact = text.indexOf(key)
    if (/^#\d+$/.test(key) && card.semanticKind !== 'choice-menu') continue
    const phrase = exact >= 0 ? exact : text.findIndex((value) => value.includes(key))
    const index = phrase >= 0 ? phrase : text.findIndex((value) => words.some((word) => value.includes(word)))
    const rank = exact >= 0 ? 0 : phrase >= 0 ? 1 : 2
    hits.push({ id, rank, excerpt: fields[index], routeMatch: index >= fields.length && card.section === key })
  }
  return hits.sort((a, b) => a.rank - b.rank)
}
