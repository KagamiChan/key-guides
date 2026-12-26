import { measureCard, type GuideNode, type MeasureCard, type SectionArtifact } from '@key-guides/core'

export type Edge = Omit<SectionArtifact['edges'][number], 'track'>
// A hidden join is a pass-through with one successor. Preserve incoming
// source order and port identity even when multiple joins form a chain.
export function restoreJoins(edges: Edge[], joins: ReadonlyMap<string, string>) {
  return edges.map((edge) => {
    let to = edge.to
    const seen = new Set<string>()
    while (joins.has(to)) {
      if (seen.has(to)) throw Error('Join cycle')
      seen.add(to)
      to = joins.get(to)!
    }
    return { ...edge, to }
  })
}

export function layout(nodes: GuideNode[], edges: Edge[], measure: MeasureCard = measureCard) {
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
  const ends: number[] = []
  const routed = edges.map((edge) => ({ ...edge, track: 0 }))
  for (const edge of routed.toSorted((a, b) => ranks.get(a.from)! - ranks.get(b.from)!)) {
    const start = ranks.get(edge.from)!
    let track = ends.findIndex((end) => end < start)
    if (track < 0) track = ends.length
    ends[track] = ranks.get(edge.to)!
    edge.track = track
  }
  const widths: number[] = [],
    levels: number[] = []
  const cards = queue.map((node) => {
    const rank = ranks.get(node.id)!
    const { width, height } = measure(node)
    const x = widths[rank] ?? 0
    widths[rank] = x + width + 32
    levels[rank] = Math.max(levels[rank] ?? 0, height)
    return { id: node.id, x, y: 0, width, height, rank }
  })
  const offsets = [0]
  for (const height of levels) offsets.push(offsets.at(-1)! + height + 48)
  for (const card of cards) card.y = offsets[card.rank]
  return { cards, edges: routed }
}
