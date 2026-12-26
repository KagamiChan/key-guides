import {
  continuationWidth,
  measureCard,
  type GuideNode,
  type MeasureCard,
  type SectionArtifact,
} from '@key-guides/core'

export type Edge = Omit<SectionArtifact['edges'][number], 'points'>
type Point = [number, number]

export function layout(
  nodes: GuideNode[],
  edges: Edge[],
  measure: MeasureCard = measureCard,
  links: SectionArtifact['links'] = [],
) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  if (byId.size !== nodes.length) throw Error('Duplicate node owner')
  const incoming = new Map(nodes.map((n) => [n.id, 0]))
  const outgoing = new Map<string, Edge[]>(nodes.map((n) => [n.id, []]))
  const ranks = new Map(nodes.map((n) => [n.id, 0]))
  for (const e of edges) {
    const from = byId.get(e.from),
      to = byId.get(e.to)
    if (!from || !to) throw Error('Dangling layout edge')
    const ports = from.kind === 'menu' ? from.options.length : from.kind === 'condition' ? 2 : 1
    if (
      !Number.isInteger(e.port) ||
      e.port < 0 ||
      e.port >= ports ||
      (from.kind === 'menu' && from.options[e.port] !== e.to) ||
      (from.kind === 'condition' &&
        (to.kind !== 'condition_branch' || to.condition !== from.id || Number(to.pass) !== e.port))
    )
      throw Error('Invalid port ' + e.from)
    outgoing.get(e.from)!.push(e)
    incoming.set(e.to, incoming.get(e.to)! + 1)
  }
  const queue = nodes.filter((n) => !incoming.get(n.id))
  for (const { id } of queue) {
    for (const { to } of outgoing.get(id)!.sort((a, b) => a.port - b.port)) {
      ranks.set(to, Math.max(ranks.get(to)!, ranks.get(id)! + 1))
      incoming.set(to, incoming.get(to)! - 1)
      if (!incoming.get(to)) queue.push(byId.get(to)!)
    }
  }
  if (queue.length !== nodes.length) throw Error('Cyclic section')
  // Place automatic checks immediately before the first dependent branch.
  // Checks with no local consumer stay together at the end of the section.
  const lastRank = Math.max(...ranks.values())
  for (const node of queue.toReversed()) {
    if (node.kind !== 'condition' && node.kind !== 'condition_branch') continue
    ranks.set(node.id, Math.min(lastRank, ...outgoing.get(node.id)!.map((e) => ranks.get(e.to)! - 1)))
  }
  for (const node of queue) {
    if (node.kind === 'condition_branch') ranks.set(node.id, ranks.get(node.condition)! + 1)
  }
  queue.sort(
    (a, b) =>
      ranks.get(a.id)! - ranks.get(b.id)! ||
      Number(a.kind.startsWith('condition')) - Number(b.kind.startsWith('condition')),
  )
  const widths: number[] = [],
    levels: number[] = []
  const continuations = Map.groupBy(links, (e) => e.from)
  const cards = queue.map((node) => {
    const rank = ranks.get(node.id)!
    const { width, height } = measure(node)
    const x = widths[rank] ?? 0
    widths[rank] = x + width + 32 + (continuations.get(node.id)?.length ?? 0) * continuationWidth
    levels[rank] = Math.max(levels[rank] ?? 0, height)
    return { id: node.id, x, y: 0, width, height, rank }
  })
  const byCard = new Map(cards.map((c) => [c.id, c]))
  const gutters = levels.map(() => 0)
  const ends: number[] = []
  const outer = Math.max(...widths)
  const paths = new Map<Edge, Point[]>()
  const offsets = [0]
  // Reserve a distinct horizontal lane at each bend. Long runs share a
  // vertical lane only after the previous approach has left its last gap.
  const routes = edges
    .toSorted((a, b) => ranks.get(a.from)! - ranks.get(b.from)!)
    .map((edge) => {
      const a = byCard.get(edge.from)!,
        b = byCard.get(edge.to)!
      const start = gutters[a.rank]++
      if (b.rank === a.rank + 1) return { edge, a, b, start }
      let track = ends.findIndex((end) => end <= a.rank)
      if (track < 0) track = ends.length
      ends[track] = b.rank
      return { edge, a, b, start, finish: gutters[b.rank - 1]++, x: outer + track * 8 }
    })
  for (const [rank, height] of levels.entries()) offsets.push(offsets[rank] + height + 32 + 8 * gutters[rank])
  for (const c of cards) c.y = offsets[c.rank]
  const lane = (rank: number, index: number) => offsets[rank] + levels[rank] + 16 + index * 8
  for (const { edge, a, b, start, finish, x } of routes) {
    const left = a.x + a.width / 2 - 3,
      right = b.x + b.width / 2 + 3
    const y = lane(a.rank, start)
    const points: Point[] = [
      [left, a.y + a.height],
      [left, y],
    ]
    if (x !== undefined && finish !== undefined) points.push([x, y], [x, lane(b.rank - 1, finish)])
    points.push([right, points.at(-1)![1]], [right, b.y])
    paths.set(edge, points)
  }
  return { cards, edges: edges.map((e) => ({ ...e, points: paths.get(e)! })) }
}
