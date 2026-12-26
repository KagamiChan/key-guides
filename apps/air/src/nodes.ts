import type { Bundle } from '@key-guides/compiler'
import type { Predicate, SemanticNode } from '@key-guides/model'
import { replay } from '@key-guides/planner'
import type { Badge, GuideNode } from '@key-guides/ui'
import {
  landings,
  answerId,
  answerLabel,
  chapterOf,
  chapters,
  events as details,
  goalKey,
  goals,
  type Planning,
  savePoints,
  skipCauses,
  warnings,
  warningText,
  type Progress,
  type RoutePlan,
} from './catalog'
import { menuCues } from './cues'
import type { Copy } from './i18n'

const saves = new Set(savePoints.map((point) => point.menu))
export const causes = new Map(skipCauses.map((cause) => [cause.id, cause]))

function menuDetails(card: SemanticNode) {
  return card as SemanticNode & {
    note: Bundle['details']['notes'][string]
    prompt: Bundle['details']['anchors'][string]['prompt']
  }
}
export function basis(test: Predicate, t: Copy, cards: Bundle['cards']): string {
  switch (test[0]) {
    case 'picked':
    case 'carried':
      return (test[0] === 'carried' ? 'DREAM · ' : '') + answerLabel([test[1], test[2]], t, cards)
    case 'and':
    case 'or': {
      const [op, ...parts] = test
      return '(' + parts.map((term) => basis(term, t, cards)).join(` ${t[op]} `) + ')'
    }
    case 'not':
      return `${t.not} (${basis(test[1], t, cards)})`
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
      return `${name} ${siblings.findIndex((g) => g.id === card.id) + 1} · ${t.text(details.sections[card.section]!.title)}`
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

export function buildNodes(cards: Bundle['cards'], t: Copy, progress: Progress, route?: RoutePlan, tools?: Planning) {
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
  if (tools)
    for (const ch of chapters) {
      const { planner, roots } = tools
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
  const dest = (id: string) => ({ id, label: title((cards[id] ?? landings[id])!, t, spoilers) })
  const nodes = new Map<string, GuideNode>()
  for (const c of Object.values(cards)) {
    const { id, semanticKind: kind } = c
    const section = c.section === 'extra' ? t.sky : t.text(details.sections[c.section]!.title)
    const badges: Badge[] = visited.has(id) ? ['visited'] : []
    const base = { id, title: title(c, t, spoilers), badges, chapter: section }
    switch (kind) {
      case 'choice-menu': {
        const { note, prompt: raw } = menuDetails(c)
        const prompt = t.text(raw)
        const cue = menuCues[c.number as keyof typeof menuCues]
        const distinct = new Set(c.children.map((child) => cards[child]!.title[t.locale])).size > 1
        nodes.set(id, {
          ...base,
          kind,
          hasSavePoint: saves.has(id),
          skipCause: skipCause(id),
          options: c.children.map((child, index) => ({ ...dest(child), index })),
          note: {
            title: cue ? [prompt, t[cue]].filter(Boolean).join(' · ') : prompt,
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
            outcome: spoilers ? t.text(menuDetails(cards[c.owner]!).note.options[index]!) : t.hide,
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
          checks: requirements.map((test) => basis(test, t, cards)),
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
              : t.text(details.terminals[id]!.retry)
        nodes.set(id, {
          ...base,
          kind,
          summary: spoilers || c.section === 'extra' || c.section === 'summer' ? retry : t.hide,
        })
        break
      }
      case 'event': {
        const event = details.events[goalKey(id)]!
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
  // Mark the chapter continuations before the neighbouring sections load.
  for (const card of Object.values(cards)) {
    if (!('next' in card) || nodes.has(card.next)) continue
    const next = landings[card.next]!
    const base = {
      id: next.id,
      chapter: t.text(details.sections[next.section]!.title),
      title: t.next + ' · ' + title(next, t, spoilers),
    }
    const kind = next.semanticKind
    if (kind === 'choice-menu') nodes.set(next.id, { ...base, kind, options: [], hasSavePoint: saves.has(next.id) })
    else if (kind === 'condition') nodes.set(next.id, { ...base, kind, checks: [], branches: [], result: t.unknown })
    else if (kind === 'ending') nodes.set(next.id, { ...base, kind, summary: '' })
    else throw Error('Unexpected section boundary: ' + next.id)
  }
  return nodes
}
