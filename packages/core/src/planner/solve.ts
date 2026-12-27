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

export function forward(graph: PlannerGraph, start: number | readonly number[]) {
  const starts = new Set(typeof start === 'number' ? [start] : start)
  const parents = new Map<number, [number, number]>()
  const queue = [...starts]
  for (const i of queue) {
    graph.rows[i].children.forEach((child, pick) => {
      if (!starts.has(child) && !parents.has(child)) {
        parents.set(child, [i, pick])
        queue.push(child)
      }
    })
  }
  return {
    queue,
    has: (row: number) => starts.has(row) || parents.has(row),
    pathTo(end: number, prefix?: (origin: number) => PickStep[]) {
      if (!starts.has(end) && !parents.has(end)) return undefined
      const path: PickStep[] = []
      while (!starts.has(end)) {
        const [from, pick] = parents.get(end)!
        end = from
        path.push([graph.rows[end].site, pick])
      }
      return prefix ? prefix(end).concat(path.reverse()) : path.reverse()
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
  return { distance, plan }
}
