import { type PlannerGraph, type PickStep } from './replay.ts'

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
