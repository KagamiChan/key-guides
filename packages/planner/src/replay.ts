import type { Pick, Predicate, ReadingGraph } from '@key-guides/model'

export interface PriorHistory {
  requires: Pick[]
  exclude?: Pick
}

export interface State {
  site: string
  children: number[]
  score: number
  // Evidence for a possible later chapter. Never a playable successor.
  carry?: string
}
export interface EventTarget {
  /** Ordered requirements. A null answer matches any recorded pick at that menu. */
  steps: [string, number | null][]
  exclude?: Pick
}
export interface PlannerGraph {
  game: string
  build: number
  sha256: string
  roots: Record<string, number>
  rows: State[]
  nodes: ReadingGraph['nodes']
  clearBits: Record<number, number>
  routes: string[]
  events: Record<string, EventTarget>
  prior: Record<string, Record<string, PriorHistory>>
  scoreRegister?: number
}
export type Truth = boolean | 'unknown'
export interface Evidence {
  // A missing menu was skipped. Use 'unknown' for an unobserved answer or visit.
  picks: ReadonlyMap<string, number | 'unknown'>
  score: number | 'unknown'
  history: number | 'unknown'
  clearBits: Record<number, number>
}
export function evaluate(test: Predicate, facts: Evidence): Truth {
  const { picks, history, score } = facts
  switch (test[0]) {
    case 'picked':
    case 'visited':
    case 'carried': {
      const value = picks.get(test[1])
      if (value === 'unknown') return value
      if (test[0] === 'visited') return value !== undefined
      if (test[0] === 'carried' && value === undefined) return history === 'unknown' ? history : !!history
      return value === test[2]
    }
    case 'score':
      return score === 'unknown' ? score : score >= test[1]
    case 'clear': {
      const mask = facts.clearBits[test[1]]
      if (!mask) throw new Error(`Unknown clear register ${test[1]}`)
      return history === 'unknown' ? history : !!(history & mask)
    }
    case 'not': {
      const result = evaluate(test[1], facts)
      return result === 'unknown' ? result : !result
    }
    case 'and':
    case 'or': {
      const decisive = test[0] === 'or'
      let result: Truth = !decisive
      const [, ...terms] = test
      for (const term of terms) {
        const value = evaluate(term, facts)
        if (value === decisive) return decisive
        if (value === 'unknown') result = value
      }
      return result
    }
  }
}

export interface Context {
  root: string
  state: number
  checkpoints: number[]
  checks: { gate: string; passed: boolean; after: number }[]
}
export interface Replay {
  visits: readonly Pick[]
  contexts: Context[]
  conflict?: number
}

export function replay(graph: PlannerGraph, roots: string | readonly string[], visits: readonly Pick[]): Replay {
  const starts = typeof roots === 'string' ? [roots] : roots
  let contexts = starts.map((root): Context => {
    const state = graph.roots[root]
    if (state === undefined) throw new Error(`Unknown root ${root}`)
    return { root, state, checkpoints: [state], checks: [] }
  })
  if (!contexts.length) throw new Error('Expected at least one admitted history')
  const picks = new Map<string, number>()
  for (const [position, [site, index]] of visits.entries()) {
    picks.set(site, index)
    contexts = contexts.filter((context) => {
      const row = graph.rows[context.state]!
      const child = row.children[index]
      if (row.site !== site || !Number.isInteger(index) || child === undefined) return false
      const node = graph.nodes[site]!
      if (!('options' in node)) throw new Error(`Not a menu: ${site}`)
      const history = Number(context.root.split('/')[1])
      let next = node.options[index]!
      while (true) {
        const gate = graph.nodes[next]!
        if (!('test' in gate)) break
        const passed = evaluate(gate.test, {
          picks,
          score: graph.rows[child]!.score,
          history,
          clearBits: graph.clearBits,
        })
        if (passed === 'unknown') throw new Error(`Unresolved gate ${next}`)
        context.checks.push({ gate: next, passed, after: position })
        next = passed ? gate.yes : gate.no
      }
      if (next !== graph.rows[child]!.site) throw new Error(`Gate disagreement at ${site}/${index}`)
      context.state = child
      context.checkpoints.push(child)
      return true
    })
    if (!contexts.length) return { visits, contexts, conflict: position }
  }
  return { visits, contexts }
}

export function advance(target: EventTarget, matched: number, site: string, index: number) {
  if (target.exclude?.[0] === site && target.exclude[1] === index) return -1
  const next = target.steps[matched]
  return next && next[0] === site && (next[1] === null || next[1] === index) ? matched + 1 : matched
}
