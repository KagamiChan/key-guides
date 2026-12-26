import { type PlannerGraph, type PickStep } from './replay.ts'

// Parents precede children regardless of the verifier's row numbering.
export function topologicalOrder({ rows }: PlannerGraph) {
  const degree = rows.map(() => 0)
  for (const r of rows)
    for (const child of r.children) {
      if (!rows[child]) throw Error('Dangling planner edge')
      degree[child]++
    }
  const order = degree.flatMap((d, i) => (d ? [] : [i]))
  for (const i of order) for (const child of rows[i].children) if (!--degree[child]) order.push(child)
  if (order.length !== rows.length) throw Error('Cyclic planner')
  return order
}

export function forward(graph: PlannerGraph, start: number) {
  const parents = new Map<number, [number, number]>()
  const queue = [start]
  for (const i of queue) {
    graph.rows[i].children.forEach((child, pick) => {
      if (!parents.has(child)) {
        parents.set(child, [i, pick])
        queue.push(child)
      }
    })
  }
  return {
    queue,
    pathTo(end: number) {
      if (end !== start && !parents.has(end)) return undefined
      const path: PickStep[] = []
      while (end !== start) {
        const [from, pick] = parents.get(end)!
        end = from
        path.push([graph.rows[end].site, pick])
      }
      return path.reverse()
    },
  }
}

// Intersect pick sets across all viable suffixes, including longer alternatives.
// A bit represents a physical choice across every occurrence of its menu.
export function backward(graph: PlannerGraph, goal: string, order = topologicalOrder(graph)) {
  const { rows } = graph
  const distance = rows.map(() => Infinity)
  const required = rows.map(() => 0n)
  const bits = new Map<string, bigint>()
  function bit(site: string, pick: number) {
    const key = site + ':' + pick
    if (!bits.has(key)) bits.set(key, 1n << BigInt(bits.size))
    return bits.get(key)!
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k],
      row = rows[i]
    if (row.site === goal) {
      distance[i] = 0
      continue
    }
    row.children.forEach((child, pick) => {
      if (!Number.isFinite(distance[child])) return
      const must = required[child] | bit(row.site, pick)
      required[i] = distance[i] === Infinity ? must : required[i] & must
      distance[i] = Math.min(distance[i], 1 + distance[child])
    })
  }
  function plan(start: number) {
    if (!Number.isFinite(distance[start])) return undefined
    const witness: PickStep[] = []
    let i = start
    while (distance[i] > 0) {
      const row = rows[i]
      const pick = row.children.findIndex((j) => distance[j] + 1 === distance[i])
      witness.push([row.site, pick])
      i = row.children[pick]
    }
    const must = ([site, j]: PickStep) => Boolean(required[start] & bit(site, j))
    return { exit: goal, witness, required: witness.filter(must), optional: witness.filter((p) => !must(p)) }
  }
  function classify(row: number, pick: number) {
    const { site, children } = rows[row]
    if (children[pick] === undefined) throw Error('Invalid choice')
    if (!Number.isFinite(distance[row]) || !distance[row]) return 'unreachable'
    if (distance[children[pick]] === Infinity) return 'trap'
    return required[row] & bit(site, pick) ? 'required' : 'optional'
  }
  return { distance, plan, classify }
}

// Compare only histories at the same physical question, never a checklist.
export function routeWarning(graph: PlannerGraph, rows: number[], pick: number, exits: string[]) {
  if (!rows.length || new Set(rows.map((i) => graph.rows[i].site)).size !== 1) throw Error('Ambiguous question')
  const solutions = exits.map((goal) => backward(graph, goal))
  const viable = rows.filter((i) => solutions.some((s) => Number.isFinite(s.distance[i])))
  if (!viable.length) return 'unreachable'
  const lost = viable.filter((i) => solutions.every((s) => ['trap', 'unreachable'].includes(s.classify(i, pick))))
  return lost.length === viable.length ? 'loss' : lost.length ? 'risk' : 'safe'
}
