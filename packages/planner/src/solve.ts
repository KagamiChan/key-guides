import type { Pick } from '@key-guides/model'
import { advance, replay, type PlannerGraph, type PriorHistory, type Replay } from './replay.ts'

export interface Solution {
  witness: Pick[]
  /** Shortest prefix of this witness satisfying the event, or 0 if the retained history already does. */
  eventDoneAt?: number
  required: Pick[]
  replaceable: Pick[]
  exit: string
  handoff?: { after: number; root: string }
  prior?: PriorHistory
}

interface Win {
  length: number
  must: Set<string>
  answer?: number
  transfer?: string
}
const key = (site: string, index: number) => `${site}/${index}`

/** Backward reachability on (decision state, ordered event progress).
 * Intersect obligations over all winning arms, including longer alternatives. */
function solver(graph: PlannerGraph, goal: string) {
  const event = graph.events[goal]
  const memo = new Map<number, Win | null>()
  function solve(state: number, progress: number): Win | null {
    if (progress < 0) return null
    const address = progress * graph.rows.length + state
    const known = memo.get(address)
    if (known !== undefined) return known
    const row = graph.rows[state]!
    let best: Win | null = null
    if (!row.children.length) {
      if (event ? progress === event.steps.length : row.site === goal) {
        best = { length: 0, must: new Set() }
      } else if (event && row.carry) {
        // An event may require a later chapter. Keep the boundary explicit.
        const later = solve(graph.roots[row.carry]!, progress)
        if (later) best = { ...later, transfer: row.carry }
      }
    }
    for (const [index, child] of row.children.entries()) {
      const next = event ? advance(event, progress, row.site, index) : progress
      const win = solve(child, next)
      if (!win) continue
      const answer = key(row.site, index)
      if (!best) {
        best = { length: win.length + 1, must: new Set(win.must).add(answer), answer: index }
      } else {
        for (const item of best.must) if (item !== answer && !win.must.has(item)) best.must.delete(item)
        if (win.length + 1 < best.length) {
          best.length = win.length + 1
          best.answer = index
        }
      }
    }
    memo.set(address, best)
    return best
  }

  function solution(state: number, progress: number): Solution | null {
    const start = solve(state, progress)
    if (!start) return null
    const witness: Pick[] = []
    let eventDoneAt: number | undefined
    let handoff: Solution['handoff']
    while (true) {
      if (event && progress === event.steps.length) eventDoneAt ??= witness.length
      const row = graph.rows[state]!
      const { transfer, answer } = solve(state, progress)!
      if (transfer) {
        handoff = { after: witness.length, root: transfer }
        state = graph.roots[transfer]!
      } else if (answer !== undefined) {
        witness.push([row.site, answer])
        if (event) progress = advance(event, progress, row.site, answer)
        state = row.children[answer]!
      } else {
        const required = witness.filter(([site, index]) => start.must.has(key(site, index)))
        const replaceable = witness.filter(([site, index]) => !start.must.has(key(site, index)))
        return {
          witness,
          required,
          replaceable,
          exit: row.site,
          ...(handoff && { handoff }),
          ...(eventDoneAt !== undefined && { eventDoneAt }),
        }
      }
    }
  }
  return { solve, solution }
}

/** keep is the longest viable prefix length. Never edit the recorded suffix.
 * When supplied, priorVisits must be a complete run to the indicated carry. */
export function plan(graph: PlannerGraph, run: Replay, goal: string, priorVisits?: readonly Pick[]) {
  const { solution } = solver(graph, goal)
  const event = graph.events[goal]
  const carries =
    priorVisits && replay(graph, Object.keys(graph.roots), priorVisits).contexts.map((c) => graph.rows[c.state]!.carry)
  return run.contexts.map(({ root, checkpoints }) => {
    if (carries && !carries.includes(root)) return { root, keep: null, result: null }
    const prior = graph.prior[root]?.[goal]
    let progress = 0
    if (event && prior) {
      if (priorVisits) {
        for (const [site, index] of priorVisits) progress = advance(event, progress, site, index)
      } else progress = prior.requires.length
    }
    const stages = [progress]
    if (event)
      for (const [site, index] of run.visits) {
        progress = advance(event, progress, site, index)
        stages.push(progress)
      }
    for (let keep = checkpoints.length - 1; keep >= 0; keep--) {
      const result = solution(checkpoints[keep]!, stages[keep] ?? 0)
      if (!result) continue
      if (prior && !priorVisits && (prior.requires.length || prior.exclude)) result.prior = prior
      return { root, keep, result }
    }
    return { root, keep: null, result: null }
  })
}

/** A fork is valid only at the same offered menu in every surviving history. */
export function savePoints(graph: PlannerGraph, run: Replay, first: string, second: string) {
  const a = solver(graph, first),
    b = solver(graph, second)
  const states = run.contexts.map((c) => graph.rows[c.state]!)
  const menu = states[0]
  const forks: { site: string; first: number; second: number }[] = []
  if (!menu || first === second || states.some((row) => row.site !== menu.site)) return forks
  // Only advertise chapter-local ending forks. Event reload semantics are unknown.
  if (graph.events[first] || graph.events[second]) return forks
  for (const i of menu.children.keys())
    for (const j of menu.children.keys()) {
      if (i !== j && states.every((row) => a.solve(row.children[i]!, 0) && b.solve(row.children[j]!, 0))) {
        forks.push({ site: menu.site, first: i, second: j })
      }
    }
  return forks
}

export function opportunities(graph: PlannerGraph, run?: Replay) {
  const memo = new Map<number, Set<string>>()
  function reachable(state: number): Set<string> {
    const known = memo.get(state)
    if (known) return known
    const { site, children } = graph.rows[state]!
    const section = graph.nodes[site]!.section
    const routes = new Set<string>()
    if (!children.length && graph.routes.includes(section)) routes.add(section)
    for (const child of children) for (const route of reachable(child)) routes.add(route)
    memo.set(state, routes)
    return routes
  }
  const bySite = new Map<string, { lost: Set<string>; kept: Set<string> }[]>()
  const states = run ? run.contexts.map((c) => c.state) : graph.rows.keys()
  for (const state of states) {
    const { site, children } = graph.rows[state]!
    if (!children.length) continue
    const options = bySite.get(site) ?? children.map(() => ({ lost: new Set<string>(), kept: new Set<string>() }))
    bySite.set(site, options)
    for (const [index, child] of children.entries()) {
      const option = options[index]!
      for (const route of reachable(state)) {
        if (reachable(child).has(route)) option.kept.add(route)
        else option.lost.add(route)
      }
    }
  }
  const result: Record<string, { lose: string[]; risk: string[] }[]> = {}
  for (const [site, options] of bySite) {
    if (options.some((o) => o.lost.size))
      result[site] = options.map(({ lost, kept }) => ({
        lose: [...lost].filter((route) => !kept.has(route)).sort(),
        risk: [...lost].filter((route) => kept.has(route)).sort(),
      }))
  }
  return result
}
