import { kanonRoots } from '@key-guides/kanon/policy'
import { evaluate, opportunities, plan, replay, type Replay } from '@key-guides/planner'
import type { Pick } from '@key-guides/model'
import type { HistoryBit } from '@key-guides/ui'
import type { Guide } from './catalog'

export const storageKey = 'key-guide.kanon.progress.v1'
export interface Progress {
  build: number
  nayuki: HistoryBit
  mai: HistoryBit
  visits: Pick[]
  goal: string
  spoilers: boolean
  achievements: string[]
  events: string[]
  exits: string[]
  achievementGoal?: string
}
export function fresh(guide: Guide): Progress {
  return {
    build: guide.planner.build,
    nayuki: 'unknown',
    mai: 'unknown',
    visits: [],
    goal: '',
    spoilers: false,
    achievements: [],
    events: [],
    exits: [],
  }
}
export function restore(guide: Guide, raw: string): Progress {
  const p = JSON.parse(raw)
  const bit = (v: unknown) => v === 0 || v === 1 || v === 'unknown'
  if (
    p?.build !== guide.planner.build ||
    !bit(p.nayuki) ||
    !bit(p.mai) ||
    typeof p.spoilers !== 'boolean' ||
    (p.goal !== '' && !guide.goals.includes(p.goal)) ||
    !Array.isArray(p.visits) ||
    p.visits.length > guide.menus.length ||
    !p.visits.every(
      (v: unknown) =>
        Array.isArray(v) &&
        v.length === 2 &&
        typeof v[0] === 'string' &&
        Number.isInteger(v[1]) &&
        guide.menus.some((m) => m.id === v[0] && v[1] >= 0 && v[1] < m.children.length),
    )
  ) {
    throw new Error('Incompatible progress')
  }
  // Older v1 saves may lack one or more manual checklists.
  function checked(ids: string[], saved: unknown) {
    return Array.isArray(saved) ? ids.filter((id) => saved.includes(id)) : []
  }
  const achievements = checked(
    guide.achievements.map(({ id }) => id),
    p.achievements,
  )
  const events = checked(guide.eventGoals, p.events)
  const exits = checked(guide.exits, p.exits)
  const achievementGoal = guide.achievements.find((item) => item.id === p.achievementGoal && item.exitId === p.goal)?.id
  return { ...p, achievements, events, exits, achievementGoal }
}

type Checklist = 'achievements' | 'events' | 'exits'
export type Change = Partial<Omit<Progress, 'build' | Checklist>> & {
  check?: { list: Checklist; id: string; checked: boolean }
}

export function mergeProgress(latest: Progress, displayed: Progress, change: Change) {
  const { check, ...patch } = change
  if (patch.visits && JSON.stringify(latest.visits) !== JSON.stringify(displayed.visits)) {
    return { progress: latest, conflict: true }
  }
  const progress = { ...latest, ...patch }
  if (patch.goal !== undefined) progress.achievementGoal = patch.achievementGoal
  if (check) {
    const items = new Set(latest[check.list])
    if (check.checked) items.add(check.id)
    else items.delete(check.id)
    progress[check.list] = [...items]
  }
  return { progress, conflict: false }
}
const clear = (bit: HistoryBit) => (bit === 'unknown' ? bit : bit === 1)
export function analyze(guide: Guide, p: Progress) {
  const { planner } = guide
  const roots = kanonRoots({ nayuki: clear(p.nayuki), mai: clear(p.mai) })
  const run = replay(planner, roots, p.visits)
  // A branch is confirmed only if every compatible history took it.
  const checks = new Map<string, boolean>()
  for (const { gate, passed } of run.contexts[0]?.checks ?? []) {
    if (run.contexts.every((c) => c.checks.some((x) => x.gate === gate && x.passed === passed))) {
      checks.set(gate, passed)
    }
  }
  const rows = run.contexts.map((c) => planner.rows[c.state]!)
  const sites = [...new Set(rows.map((row) => row.site))]
  const target = p.goal.replace(/^event\//, '')
  const plans = p.goal ? plan(planner, run, target) : []
  // With a known missing clear, compare against all starts to explain the lock.
  const candidates =
    plans.length && plans.every((path) => !path.result)
      ? plan(planner, replay(planner, Object.keys(planner.roots), []), target)
      : plans
  const reachable = candidates.filter((path) => path.result)
  const prerequisite = (['nayuki', 'mai'] as const).find((route, i) => {
    const cleared = (path: (typeof plans)[number]) => Number(path.root.split('/')[1]) & (1 << i)
    return reachable.length && candidates.some((path) => !cleared(path)) && reachable.every(cleared) && p[route] !== 1
  })
  // Only merge identical advice, including the rollback boundary and obligations.
  const groups = new Map<string, { roots: string[]; path: (typeof plans)[number] }>()
  for (const path of plans) {
    const key = JSON.stringify([path.keep, path.result])
    const group = groups.get(key) ?? { roots: [], path }
    group.roots.push(path.root)
    groups.set(key, group)
  }
  // Different histories can agree on the immediate answer but diverge later.
  const first = plans[0]?.result?.witness[0]
  const next =
    first &&
    plans.every(({ keep, result }) => {
      const step = result?.witness[0]
      return result?.eventDoneAt !== 0 && keep === p.visits.length && step?.[0] === first[0] && step[1] === first[1]
    })
      ? first
      : undefined
  const agreed = groups.size === 1 ? plans[0] : undefined
  const advice = new Map<string, 'required' | 'free'>()
  if (agreed?.result && agreed.keep === p.visits.length) {
    const { witness, eventDoneAt, required } = agreed.result
    for (const [site, i] of witness.slice(0, eventDoneAt)) {
      advice.set(site + '/' + i, required.some(([s, j]) => s === site && j === i) ? 'required' : 'free')
    }
  }
  return {
    run,
    sites,
    score: rows[0]?.score,
    groups: [...groups.values()],
    prerequisite,
    next,
    advice,
    warnings: opportunities(planner, run),
    checks,
    picks: new Map(p.visits.slice(0, run.conflict)),
  }
}
export type Analysis = ReturnType<typeof analyze>

export function retrySources(guide: Guide, exit: string) {
  return Object.entries(guide.details.events.terminals[exit]?.retryBySource ?? {}).map(([source, cases]) => {
    // A failed automatic check follows the player's last visible menu.
    const menu =
      guide.cards[source]!.semanticKind === 'condition'
        ? guide.menus.find(({ id }) => guide.edges[id]?.includes(source))!.id
        : source
    return { source, menu, cases }
  })
}

export function retryHints(guide: Guide, run: Replay, exit: string) {
  const retries = guide.details.events.terminals[exit]?.retryBySource
  if (!retries) return []
  const hints = run.contexts.map((context) => {
    const row = guide.planner.rows[context.state]!
    const last = run.visits.length - 1
    const check = context.checks.at(-1)
    const source = check?.after === last ? check.gate : run.visits[last]?.[0]
    if (!source || row.site !== exit) return []
    return (
      retries[source]?.filter(
        (item) =>
          !item.when ||
          evaluate(item.when, {
            picks: new Map(run.visits),
            score: row.score,
            history: Number(context.root.split('/')[1]),
            clearBits: guide.planner.clearBits,
          }) === true,
      ) ?? []
    )
  })
  return hints[0]?.filter((item) => hints.every((group) => group.includes(item))) ?? []
}
