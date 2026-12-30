import { z } from 'zod'
import { id, index } from '../references.ts'
import { forward } from './solve.ts'
import { pick, type PickStep, type Handoff, type PlannerGraph } from './replay.ts'

export const eventGoal = z.strictObject({
  id,
  identity: z.strictObject({
    start: index,
    stop: index,
    join: index,
    serial: index.nullable(),
    distinct: index,
    images: z.array(z.tuple([index, index])),
    tier: z.enum(['messagePrefix', 'resourceAction', 'editorial']),
  }),
  requiredBits: z.array(index),
  scope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('episode'), entry: id }),
    z.strictObject({ kind: z.literal('linked'), entry: id, from: id }),
  ]),
  trigger: z.strictObject({ kind: z.literal('arm'), site: id, pass: z.boolean() }),
  condition: z.literal('zeroContributions').optional(),
  prior: z.array(pick),
  pick,
  exclude: pick.nullable(),
  visit: id.nullable(),
  before: z.boolean(),
  frontier: z.array(id).min(1),
})
export type EventGoal = z.infer<typeof eventGoal>
export type EventPosition = { row: number; progress: number; visited: boolean; linked: boolean; hit: boolean }

// Derivative of the Lean-certified prefix language. Failed first answers and
// exclusions are absorbing. The planner never needs the completed-play visit.
export function eventMonitor(graph: PlannerGraph, goal: EventGoal, link?: Handoff) {
  const { scope } = goal
  const linked = scope.kind === 'linked'
  const origins = graph.roots.flatMap((r, i) =>
    (
      linked
        ? scope.from === link?.source &&
          scope.entry === link.scene &&
          forward(graph, r.row).queue.some((j) => graph.rows[j].site === scope.from)
        : r.scene === scope.entry
    )
      ? [i]
      : [],
  )
  const steps = [...goal.prior, goal.pick]
  const matches = (a: PickStep | null, site: string, j: number) => a?.[0] === site && a[1] === j
  function start(root: number): EventPosition {
    const r = graph.roots[root]
    if (!origins.includes(root)) throw Error('Unproved event start')
    return arrive({ row: r.row, progress: 0, visited: false, linked: false, hit: false })
  }
  function arrive(s: EventPosition): EventPosition {
    if (
      s.linked === linked &&
      s.progress === steps.length &&
      (!goal.before || !goal.visit || s.visited) &&
      goal.frontier.includes(graph.rows[s.row].site)
    )
      s.hit = true
    return s
  }
  function answer(s: EventPosition, j: number) {
    const { site, children } = graph.rows[s.row]
    const row = children[j]
    if (row === undefined) throw Error('Invalid event answer')
    let { progress } = s
    if (matches(goal.exclude, site, j)) progress = -1
    else if (progress >= 0 && progress < steps.length) {
      if (matches(goal.pick, site, j) && progress !== goal.prior.length) progress = -1
      else if (matches(steps[progress], site, j)) progress++
    }
    return arrive({ ...s, row, progress, visited: s.visited || (goal.before && site === goal.visit) })
  }
  function transfer(s: EventPosition) {
    if (!linked || !link || s.linked || graph.rows[s.row].site !== link.source) return
    const history = Number(graph.heard.includes(s.row))
    const root = graph.roots.find((r) => r.scene === link.scene && r.history === history)
    if (!root) throw Error('Missing event link')
    return arrive({ ...s, row: root.row, linked: true })
  }
  function follow(s: EventPosition, picks: readonly PickStep[]) {
    for (const [site, j] of picks) {
      if (graph.rows[s.row].site !== site) throw Error('Incompatible event history')
      s = answer(s, j)
    }
    return s
  }
  const key = (s: EventPosition) =>
    (s.row * (steps.length + 2) + s.progress + 1) * 8 + Number(s.visited) * 4 + Number(s.linked) * 2 + Number(s.hit)
  function positions(starts: EventPosition[], target: string) {
    const found: EventPosition[] = []
    const seen = new Set<number>()
    const queue = [...starts]
    for (const s of queue) {
      const id = key(s)
      if (seen.has(id)) continue
      seen.add(id)
      const r = graph.rows[s.row]
      if (r.site === target) found.push(s)
      r.children.forEach((_, j) => queue.push(answer(s, j)))
      const next = transfer(s)
      if (next) queue.push(next)
    }
    return found
  }
  // Cache one successful continuation per product state. This is an
  // example, with no minimum-length or unique-route claim.
  const paths = new Map<number, PickStep[] | undefined>()
  function plan(s: EventPosition): PickStep[] | undefined {
    if (s.hit) return []
    if (s.progress < 0) return
    const id = key(s)
    if (paths.has(id)) return paths.get(id)
    const r = graph.rows[s.row]
    const next = transfer(s)
    let path = next && plan(next)
    for (let j = 0; j < r.children.length; j++) {
      const tail = plan(answer(s, j))
      if (tail) {
        path = [[r.site, j], ...tail]
        break
      }
    }
    paths.set(id, path)
    return path
  }
  function compatible(initial: EventPosition, join: string | undefined, picks: PickStep[], rows: number[]) {
    const candidates = join === undefined ? [initial] : positions([initial], join)
    return candidates.flatMap((s) => {
      for (const [site, j] of picks) {
        const current = graph.rows[s.row]
        if (current.site !== site || current.children[j] === undefined) return []
        s = answer(s, j)
      }
      return rows.includes(s.row) ? [s] : []
    })
  }
  return { origins, start, answer, transfer, follow, positions, compatible, plan }
}
