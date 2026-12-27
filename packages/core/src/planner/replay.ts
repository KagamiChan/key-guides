import { z } from 'zod'
import { id, index } from '../references.ts'

export const pick = z.tuple([id, index])
export type PickStep = z.infer<typeof pick>
export const plannerGraph = z.strictObject({
  rows: z.array(z.strictObject({ site: id, children: z.array(index) })).min(1),
  roots: z.array(z.strictObject({ row: index, scene: id, history: index, entry: index })).min(1),
  scores: z.array(z.int()),
  heard: z.array(index),
})
export type PlannerGraph = z.infer<typeof plannerGraph>
export const handoff = z.strictObject({ source: id, scene: id, heardPick: pick })
export type Handoff = z.infer<typeof handoff>
export function replay(graph: PlannerGraph, root: number, picks: readonly PickStep[], carry?: Handoff) {
  let row = graph.roots[root]?.row
  if (row === undefined) throw Error('Unknown root')
  for (const [site, index] of picks) {
    const current = graph.rows[row]
    if (current.site !== site || current.children[index] === undefined) throw Error('Invalid answer at ' + site)
    row = current.children[index]
  }
  const current = graph.rows[row]
  const nextRoot =
    current.site === carry?.source
      ? graph.roots.findIndex((r) => r.scene === carry.scene && r.history === Number(graph.heard.includes(row)))
      : undefined
  if (nextRoot === -1) throw Error('Missing handoff')
  return { row, site: current.site, score: graph.scores[row], terminal: !current.children.length, nextRoot }
}
