import type { Diagram, Locale, SemanticNode } from '@key-guides/model'

export const cardWidth = 224

// Measure intrinsic slots at the active font, locale and state. A caller with
// ResizeObserver border-box measurements can supply those directly to layout.
export function cardHeight(labelHeight: number, badgesHeight = 0) {
  return Math.max(52, 2 * (12 + 1) + labelHeight + (badgesHeight ? 8 + badgesHeight : 0))
}

export function restoreEdges(diagram: Diagram) {
  const edges: Record<string, string[]> = {}
  for (const group of Object.values(diagram.groups)) {
    for (const [id, links] of Object.entries(group)) {
      if (edges[id]) throw new Error(`Duplicate group owner for ${id}`)
      edges[id] = links.map((link) => diagram.hidden[link] ?? link)
    }
  }
  return edges
}

type Measure = (card: SemanticNode, locale: Locale, width: number) => number
type Box = { id: string; x: number; y: number; width: number; height: number }
type Link = { from: string; to: string; port: number; count: number }
type Tracks = { link: Link; low: number; high: number }[][]
const spacing = 12

// Pack disjoint spans on the same track. Only a split or a true join can
// share ink. Use row indices for vertical gutters and pixels for row gaps.
function reserve(tracks: Tracks, link: Link, a: number, b: number) {
  const low = Math.min(a, b),
    high = Math.max(a, b)
  let index = 0
  while (
    tracks[index]?.some(
      (span) => span.link.from !== link.from && span.link.to !== link.to && span.low <= high && low <= span.high,
    )
  )
    index++
  ;(tracks[index] ??= []).push({ link, low, high })
  return index
}

export interface LayoutOptions {
  cardWidth?: number
  colGap?: number
}

/** Longest-path ranks give shared destinations one landing below all parents.
 * Event annotations occupy space beside options but add no playable edges. */
export function layout(
  cards: Record<string, SemanticNode>,
  diagram: Diagram,
  locale: Locale,
  measure: Measure,
  { cardWidth: widthOfCard = cardWidth, colGap = 32 }: LayoutOptions = {},
) {
  const edges = restoreEdges(diagram)
  const links: Link[] = []
  const rank = new Map<string, number>()
  const heights = new Map<string, number>()
  const groups: Record<string, string[]> = {}
  const owner = new Map<string, string>()
  for (const [entry, group] of Object.entries(diagram.groups)) {
    groups[entry] = []
    for (const id of Object.keys(group)) owner.set(id, entry)
  }
  function connect(from: string, to: string, port = 0, count = 1) {
    if (!cards[to]) throw new Error(`Unknown landing ${to}`)
    links.push({ from, to, port, count })
    rank.set(to, Math.max(rank.get(to) ?? 0, (rank.get(from) ?? 0) + 1))
  }
  const visited = new Set<string>()
  const sorted: string[] = []
  function visit(id: string) {
    if (visited.has(id)) return
    visited.add(id)
    for (const child of (edges[id] ?? []).toReversed()) visit(child)
    sorted.push(id)
  }
  Object.keys(cards).toReversed().forEach(visit)
  for (const id of sorted.reverse()) {
    const card = cards[id]!
    if ('children' in card) {
      const destinations = edges[id]
      if (destinations?.length !== card.children.length) throw new Error(`Wrong ports at ${id}`)
      card.children.forEach((child, i) => {
        const arm = cards[child]!
        const to = destinations[i]!
        if (!('next' in arm) || arm.owner !== id || arm.next !== to) throw new Error(`Invalid join at ${child}`)
        connect(id, child, i, destinations.length)
        connect(child, to)
      })
    }
  }

  const layers: string[][] = []
  for (const card of Object.values(cards)) {
    const { id } = card
    const height = measure(card, locale, widthOfCard)
    if (!Number.isFinite(height) || height < 52) throw new Error(`Invalid measured height for ${id}`)
    heights.set(id, height)
    const group = owner.get('owner' in card ? card.owner : id)
    if (group) groups[group]!.push(id)
    if (card.semanticKind === 'event') rank.set(id, (rank.get(card.owner) ?? 0) + 1)
    const level = rank.get(id) ?? 0
    ;(layers[level] ??= []).push(id)
  }
  const pitch = widthOfCard + colGap
  const contentWidth = Math.max(1, ...layers.map((layer) => layer.length)) * pitch - colGap
  const boxes: Record<string, Box> = {}
  const channels = layers.map((layer) => {
    const left = (contentWidth - layer.length * pitch + colGap) / 2
    layer.forEach((id, index) => {
      boxes[id] = { id, x: left + pitch * index, y: 0, width: widthOfCard, height: heights.get(id)! }
    })
    return { tracks: [] as Tracks, departures: new Map<number, Link>(), top: 0, turn: false }
  })

  const left: Tracks = [],
    right: Tracks = []
  const routes = links.map((link) => {
    const { from, to } = link
    const first = rank.get(from) ?? 0,
      last = rank.get(to)! - 1
    const start = channels[first]!,
      end = channels[last]!
    const side = boxes[from]!.x + widthOfCard / 2 < contentWidth / 2 ? left : right
    const lane = first === last ? undefined : reserve(side, link, first, last)
    return { link, start, end, side, lane }
  })
  const lanes = Math.max(left.length, right.length)
  const margin = Math.max(colGap / 2, 8 + lanes * spacing)
  const width = contentWidth + 2 * margin
  for (const box of Object.values(boxes)) box.x += margin

  function portX({ from, port, count }: Link) {
    return boxes[from]!.x + (widthOfCard * (port + 1)) / (count + 1)
  }
  for (const { start, link } of routes) start.departures.set(portX(link), link)

  const paths = routes.map(({ link, start, end, side, lane }) => {
    const { from, to, port } = link
    const a = boxes[from]!,
      b = boxes[to]!
    const x1 = portX(link),
      x2 = b.x + widthOfCard / 2
    const gutter =
      lane === undefined
        ? undefined
        : side === left
          ? margin - (lane + 1) * spacing
          : width - margin + (lane + 1) * spacing
    const exit = gutter === undefined ? undefined : reserve(start.tracks, link, x1, gutter)
    const approach = gutter ?? x1
    const landing = reserve(end.tracks, link, approach, x2)

    // When two rows have aligned ports, an incoming vertical can double
    // back over an unrelated outgoing stub. Finish beside it, then turn in
    // below every departure. These short turns occupy disjoint columns.
    const other = end.departures.get(x2)
    const turn = other && other.from !== from && other.to !== to
    const via = turn ? x2 + Math.sign(approach - x2) * Math.min(spacing, widthOfCard / (other.count + 1) / 2) : x2
    if (turn) end.turn = true
    return () => {
      let path = `M${x1} ${a.y + a.height}`
      if (exit !== undefined) path += ` V${start.top + exit * spacing} H${gutter}`
      path += ` V${end.top + landing * spacing} H${via}`
      if (turn) path += ` V${end.top + end.tracks.length * spacing} H${x2}`
      return { id: `${from}:${port}`, from, to, port, path: path + ` V${b.y}` }
    }
  })

  let y = 32
  layers.forEach((layer, index) => {
    for (const id of layer) boxes[id]!.y = y
    const bottom = y + Math.max(...layer.map((id) => heights.get(id)!))
    const channel = channels[index]!
    const span = Math.max(0, channel.tracks.length - 1 + Number(channel.turn)) * spacing
    const clearance = Math.max(64, span + 48)
    y = bottom + clearance
    // A simple fork rejoining one port needs just one short arrow shaft.
    // Keep busier channels centered so unrelated departures retain clearance.
    const track = channel.tracks[0]
    const join =
      !channel.turn &&
      channel.tracks.length === 1 &&
      track &&
      track.length > 1 &&
      track.every(({ link }) => link.to === track[0]!.link.to)
    channel.top = join ? y - spacing : bottom + (clearance - span) / 2
  })
  const wires = paths.map((draw) => draw())
  return { boxes, wires, groups, width, height: y, landings: { ...diagram.hidden } }
}
