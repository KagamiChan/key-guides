import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cardWidth, layout } from '@key-guides/layout'
import type { SemanticNode } from '@key-guides/model'
import {
  FlowchartCanvas,
  messages,
  type ChartEdge,
  type FlowchartCanvasProps,
  type GuideNode,
  type Locale,
} from '@key-guides/ui'
import type { Guide } from './catalog'
import type { Analysis, Progress } from './progress'
import { clearRequirement, scoreBadge } from './nodes'
import { translate } from './words'

// Cross-section destinations remain clickable landings. Only their outgoing
// ports are clipped, without modifying any executable graph or global card.
export function sliceDiagram(g: Guide, ids: Set<string>) {
  const cards: Record<string, SemanticNode> = {}
  const group: Record<string, string[]> = {}
  for (const c of g.all) {
    if (!ids.has(c.id)) continue
    cards[c.id] = c
    if (!('children' in c)) continue
    group[c.id] = g.edges[c.id]!
    for (const to of group[c.id]!) {
      if (ids.has(to)) continue
      const landing = g.cards[to]!
      cards[to] = { ...landing }
      Reflect.deleteProperty(cards[to]!, 'children')
    }
  }
  return { cards, diagram: { build: g.diagram.build, groups: { view: group }, hidden: {} } }
}

// Both wires of a transition belong to its arm, even at a shared landing.
export function edgeState(
  g: Guide,
  a: Analysis,
  from: string,
  to: string,
  nodes: Map<string, GuideNode>,
): ChartEdge['state'] {
  const source = g.cards[from]!
  const arm = 'children' in source ? g.cards[to]! : source
  if (arm.semanticKind === 'condition-branch') return a.checks.get(arm.owner) === arm.passed ? 'active' : undefined
  if (arm.semanticKind !== 'choice-option') return
  if (a.picks.get(arm.owner) === arm.source.index) return 'active'
  if (a.advice.has(arm.id) || (a.next?.[0] === arm.owner && a.next[1] === arm.source.index)) return 'plan'
  if (nodes.get(arm.id)?.badges?.includes('trap')) return 'trap'
}

interface Props {
  guide: Guide
  nodes: Map<string, GuideNode>
  ids: Set<string>
  locale: Locale
  analysis: Analysis
  progress: Progress
  onSelect: (id: string) => void
  section: string | number
  hidden: boolean
  inspectedId?: string
  locateRequest?: FlowchartCanvasProps['locateRequest']
  currentId?: string
}

export function Chart({
  guide,
  nodes,
  ids,
  locale,
  analysis,
  progress,
  onSelect,
  currentId,
  section,
  hidden,
  inspectedId,
  locateRequest,
}: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const positions = useRef(new Map<string | number, { id?: string; x: number; y: number }>())
  const subset = useMemo(() => {
    // Events annotate answers. They are never additional playable branches.
    const playable = new Set([...ids].filter((id) => guide.cards[id]!.semanticKind !== 'event'))
    return sliceDiagram(guide, playable)
  }, [guide, ids])
  const [sizes, setSizes] = useState(new Map<string, number>())
  const [available, setAvailable] = useState(0)
  const [height, setHeight] = useState(0)
  // An explicit compact width opts out of the canvas's desktop scaling.
  const width =
    !available || available >= 2 * cardWidth + 48
      ? cardWidth
      : Math.min(cardWidth - 1, Math.floor((available - 32) / 2))
  const [showMap, setShowMap] = useState(() => matchMedia('(min-width: 1120px)').matches)
  const [buttons, setButtons] = useState<HTMLElement[]>([])
  const t = translate(locale)
  const { entryId, ...chart } = useMemo(() => {
    const {
      boxes,
      wires,
      width: total,
      height,
    } = layout(subset.cards, subset.diagram, locale, (card) => sizes.get(card.id) ?? 72, {
      cardWidth: width,
      colGap: width < cardWidth ? 16 : 32,
    })
    // Parallel day entries have no incoming wires. Center each over its own
    // answers and redraw only the short forks in the gap above that row.
    const top = Math.min(...Object.values(boxes).map((box) => box.y))
    const entries = Object.values(boxes).filter((box) => box.y === top)
    const compactEntries: string[] = []
    if (entries.length > 1 && entries.every(({ id }) => subset.cards[id]!.semanticKind === 'choice-menu')) {
      const bottom = Math.max(...entries.map((box) => box.y + box.height))
      for (const entry of entries) {
        const arms = wires.filter((wire) => wire.from === entry.id)
        const children = arms.map(({ to }) => boxes[to]!)
        // Compact layouts fit two answers side by side.
        if (width < cardWidth && children.length === 2) compactEntries.push(entry.id)
        entry.x = (children[0]!.x + children.at(-1)!.x) / 2
        arms.forEach((wire, i) => {
          const child = children[i]!
          const x = entry.x + (width * (wire.port + 1)) / (arms.length + 1)
          wire.path = `M${x} ${entry.y + entry.height} V${(bottom + child.y) / 2} H${child.x + width / 2} V${child.y}`
        })
      }
    }
    const positioned = Object.values(boxes).map(({ id, ...box }) => {
      const node = nodes.get(id)!
      const title = ids.has(id) ? node.title : '↗ ' + node.chapter + ' · ' + node.title
      // Full notes already explain this status in the sheet and reader.
      const card = guide.cards[id]!
      const gate = card.semanticKind === 'choice-menu' && clearRequirement(card, progress)
      const status = gate === 'unknown' ? 'unknown' : gate === 0 ? 'skipped' : undefined
      const badges = status ? ([...(node.badges ?? []), status] as const) : node.badges
      return { ...box, node: { ...node, title, badges } }
    })
    const edges = wires.map((wire) => ({
      ...wire,
      state: edgeState(guide, analysis, wire.from, wire.to, nodes),
    }))
    const entryId = compactEntries[Math.floor(compactEntries.length / 2)]
    return { entryId, nodes: positioned, edges, size: { width: total, height } }
  }, [subset, locale, sizes, nodes, ids, width, guide, analysis, progress])

  useLayoutEffect(() => {
    const el = frame.current!
    const scroller = el.querySelector<HTMLElement>('.kg-scroller')!
    const cards = [...el.querySelectorAll<HTMLElement>('[data-node]')]
    setButtons(cards)
    const measure = () => {
      if (!scroller.clientWidth) return
      setAvailable(scroller.clientWidth)
      setHeight(scroller.clientHeight)
      const next = new Map(cards.map((btn) => [btn.dataset.node!, Math.ceil(btn.offsetHeight)]))
      setSizes((old) => (old.size === next.size && [...next].every(([id, h]) => old.get(id) === h) ? old : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    cards.forEach((btn) => observer.observe(btn))
    return () => observer.disconnect()
  }, [subset])

  // An inspection temporarily adds space around the graph. Remember only
  // ordinary browsing positions, in unscaled coordinates for the next visit.
  useLayoutEffect(() => {
    if (inspectedId || hidden || !buttons.length) return
    const view = frame.current!.querySelector<HTMLElement>('.kg-scroller')!
    function remember() {
      if (!view.clientWidth) return
      const scale = buttons[0]!.getBoundingClientRect().width / buttons[0]!.offsetWidth
      positions.current.set(section, { id: currentId, x: view.scrollLeft / scale, y: view.scrollTop / scale })
    }
    view.addEventListener('scroll', remember)
    return () => view.removeEventListener('scroll', remember)
  }, [buttons, section, currentId, inspectedId, hidden])

  const center = useCallback(
    (id = entryId) => {
      const scroller = frame.current!.querySelector<HTMLElement>('.kg-scroller')!
      const item = buttons.find((btn) => btn.dataset.node === id)
      if (!item) {
        scroller.scrollTo((scroller.scrollWidth - scroller.clientWidth) / 2, 0)
        return
      }
      const bounds = item.getBoundingClientRect()
      const viewport = scroller.getBoundingClientRect()
      // Keep the focused card visible at high zoom.
      const card = guide.cards[item.dataset.node!]!
      let top = inspectedId ? (scroller.clientHeight - bounds.height) / 2 : 32
      let middle = bounds.left + bounds.width / 2
      const menu = card.semanticKind === 'choice-option' ? guide.cards[card.owner]! : card
      if (menu.semanticKind === 'choice-menu') {
        const row = buttons.filter((btn) => menu.children.includes(btn.dataset.node!))
        const family = [item, ...row].map((btn) => btn.getBoundingClientRect())
        const left = Math.min(...family.map((r) => r.left))
        const right = Math.max(...family.map((r) => r.right))
        if (!inspectedId && right - left <= scroller.clientWidth) middle = (left + right) / 2
        const familyHeight = Math.max(...family.map((r) => r.bottom)) - bounds.top
        if (familyHeight + 12 <= scroller.clientHeight) top = Math.min(top, scroller.clientHeight - familyHeight - 6)
      }
      scroller.scrollBy(
        middle - viewport.left - scroller.clientWidth / 2,
        bounds.top - viewport.top - Math.max(0, Math.min(top, (scroller.clientHeight - bounds.height) / 2)),
      )
    },
    [entryId, buttons, guide.cards, inspectedId],
  )
  useLayoutEffect(() => {
    const view = frame.current!.querySelector<HTMLElement>('.kg-scroller')!
    if (!view.clientWidth || !buttons[0]?.isConnected || locateRequest) return
    const saved = positions.current.get(section)
    if (saved && !inspectedId && saved.id === currentId) {
      const scale = buttons[0].getBoundingClientRect().width / buttons[0].offsetWidth
      view.scrollTo(saved.x * scale, saved.y * scale)
    } else center(inspectedId ?? currentId)
  }, [buttons, section, inspectedId, currentId, sizes, available, height, hidden, locateRequest, center])
  const single = chart.nodes.length === 1
  return (
    <div
      hidden={hidden}
      className="diagram"
      ref={frame}
      data-inspecting={!!inspectedId}
      data-map={showMap}
      data-single={single}
    >
      <FlowchartCanvas
        {...chart}
        {...{ locale, onSelect, currentId, inspectedId, locateRequest }}
        readingHref="#read"
        hideReadingLink
        onReset={() => center(currentId)}
      />
      {!single && !inspectedId && (
        <button className="map-toggle action" aria-expanded={showMap} onClick={() => setShowMap(!showMap)}>
          {t('小地图', 'Map', 'マップ')} {showMap ? '▾' : '▴'}
        </button>
      )}
      {buttons.map((btn) => {
        const id = btn.dataset.node!
        const node = nodes.get(id)!
        if (node.kind !== 'choice-option') return null
        const gain = scoreBadge(guide.cards[id]!, locale)
        const events = node.impacts?.filter((item) => nodes.get(item.id)?.kind === 'event')
        const parent = guide.cards[node.menu.id]!
        return createPortal(
          <span className="kg-row annotations">
            {parent.semanticKind === 'choice-menu' && (
              <span className="kg-badge kg-neutral">
                #{parent.number}.{node.index + 1}
              </span>
            )}
            {analysis.next?.[0] === node.menu.id && analysis.next[1] === node.index && !analysis.advice.has(id) && (
              <span className="kg-badge kg-plan">{messages[locale].next}</span>
            )}
            {gain && <span className="kg-badge score">{gain}</span>}
            {node.note?.caution && (
              <span className="kg-badge kg-neutral" data-badge="route">
                {node.note.caution}
                {!progress.spoilers && (
                  <span className="kg-sr">
                    {t('显示剧透以比较路线', 'Show spoilers to compare routes', 'ネタバレを表示してルートを比較')}
                  </span>
                )}
              </span>
            )}
            {events?.map((event) => (
              <span key={event.id} className="kg-badge kg-neutral">
                {progress.spoilers ? event.label : messages[locale].event}
              </span>
            ))}
          </span>,
          btn,
          id,
        )
      })}
    </div>
  )
}
