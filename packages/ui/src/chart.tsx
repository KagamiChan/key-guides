import { useContext, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, Scan } from 'lucide-react'
import type { ChartEdge, FlowchartCanvasProps, MinimapProps, Point, PositionedNode, Size } from './types'
import { FlowchartNodeCard } from './nodes'
import { messages } from './messages'
import { InspectedNode } from './inspection'

export const cardWidth = 224

const strokes = {
  default: 'var(--chart-edge)',
  active: 'var(--focus-ring)',
  plan: 'var(--plan-foreground)',
  trap: 'var(--trap-foreground)',
}

const weights = { default: 1.5, trap: 1.5, plan: 2.5, active: 3 }
const priority = { trap: 0, default: 1, plan: 2, active: 3 }

function Wires({
  edges,
  nodes,
  size,
  width,
}: {
  edges: readonly ChartEdge[]
  nodes: readonly PositionedNode[]
  size: Size
  width: number
}) {
  const prefix = useId()
  // Only a recorded answer identifies both halves of a traversed arm.
  const recorded = new Set(
    nodes
      .filter(({ node }) => node.kind === 'choice-option' && node.badges?.includes('visited'))
      .map(({ node }) => node.id),
  )
  const ordered = edges
    .map((edge) => {
      const visited = (edge.from && recorded.has(edge.from)) || (edge.to && recorded.has(edge.to))
      const state = visited && edge.state !== 'trap' ? 'active' : (edge.state ?? 'default')
      return { edge, state } as const
    })
    .sort((a, b) => priority[a.state] - priority[b.state])
  // Destinations have a single input port. Only its last painted arm draws
  // the tip, keeping a warning on its own arm at a mixed join.
  const tips = new Map<string, ChartEdge>()
  for (const { edge } of ordered) if (edge.to) tips.set(edge.to, edge)
  return (
    <svg
      className="kg-wires"
      width={width}
      height={size.height}
      viewBox={`0 0 ${size.width} ${size.height}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        {Object.entries(strokes).map(([state, color]) => (
          <marker
            key={state}
            id={prefix + state}
            markerUnits="userSpaceOnUse"
            markerWidth="10"
            markerHeight="10"
            refX="10"
            refY="5"
            orient="auto"
          >
            <path d="M0 0L10 5L0 10Z" fill={color} />
          </marker>
        ))}
      </defs>
      {ordered.map(({ edge, state }) => {
        const tip = !edge.to || tips.get(edge.to) === edge
        return (
          <path
            key={edge.id}
            data-from={edge.from}
            data-to={edge.to}
            data-port={edge.port}
            d={edge.path}
            fill="none"
            stroke={strokes[state]}
            strokeWidth={weights[state]}
            strokeLinejoin="round"
            strokeDasharray={state === 'trap' ? '7 5' : undefined}
            markerEnd={tip ? `url(#${prefix}${state})` : undefined}
          />
        )
      })}
    </svg>
  )
}

export function Minimap({ size, nodes, viewport, currentId, onNavigate }: MinimapProps) {
  const active = nodes.find((item) => item.node.id === currentId)
  return (
    <svg
      className="kg-map"
      viewBox={`0 0 ${size.width} ${size.height}`}
      aria-hidden
      preserveAspectRatio="none"
      data-interactive={onNavigate ? '' : undefined}
      onClick={(event) => {
        const matrix = event.currentTarget.getScreenCTM()
        if (matrix && onNavigate)
          onNavigate(new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()))
      }}
    >
      {nodes.map(({ node, x, y, width = cardWidth, height }) => (
        <rect key={node.id} x={x} y={y} width={width} height={height} fill="var(--chart-edge)" />
      ))}
      <rect {...viewport} fill="none" stroke="var(--focus-ring)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {active && (
        <ellipse
          cx={active.x + (active.width ?? cardWidth) / 2}
          cy={active.y + active.height / 2}
          rx={size.width / 26}
          ry={size.height / 14}
          fill="var(--focus-ring)"
          stroke="var(--bg-canvas)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  )
}

export function FlowchartCanvas({
  size: original,
  nodes: positioned,
  edges,
  locale,
  currentId,
  onSelect,
  readingHref,
  hideReadingLink,
  onReset,
  inspectedId,
  locateRequest,
}: FlowchartCanvasProps) {
  const t = messages[locale]
  const sheetId = useContext(InspectedNode)
  const inspected = inspectedId ?? sheetId
  const instructions = useId()
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef<(Point & { id: number }) | null>(null)
  const center = useRef<Point | null>(null)
  const [scale, setScale] = useState(1)
  const [resetSeq, setResetSeq] = useState(0)
  const [available, setAvailable] = useState(0)
  const previousRatio = useRef(1)
  const [viewport, setViewport] = useState({ x: 0, y: 0, width: 0, height: 0 })

  // Hosts measuring desktop boxes can reflow their text at phone widths.
  // Compress only horizontal coordinates. Explicit compact layouts pass through.
  const ratio =
    available && positioned[0]?.width === cardWidth
      ? Math.min(1, Math.max(0.625, (available - 16) / (2 * cardWidth + 32)))
      : 1
  const size = { width: original.width * ratio, height: original.height }
  const nodes = useMemo(
    () =>
      ratio === 1
        ? positioned
        : positioned.map((item) => ({
            ...item,
            x: item.x * ratio,
            width: (item.width ?? cardWidth) * ratio,
          })),
    [positioned, ratio],
  )

  // Panning updates only the locator, even for chapters with hundreds of cards.
  const drawing = useMemo(
    () => (
      <>
        <Wires edges={edges} nodes={nodes} size={original} width={size.width} />
        {nodes.map(({ node, x, y, width }) => (
          <div key={node.id} style={{ position: 'absolute', left: x, top: y }}>
            <FlowchartNodeCard
              {...{ node, locale, onSelect, width }}
              current={node.id === currentId}
              inspected={node.id === inspected}
            />
          </div>
        ))}
      </>
    ),
    [edges, original, size.width, nodes, locale, onSelect, currentId, inspected],
  )

  useLayoutEffect(() => {
    const el = scroller.current!
    if (center.current) {
      el.scrollTo(center.current.x * scale - el.clientWidth / 2, center.current.y * scale - el.clientHeight / 2)
      center.current = null
    } else if (previousRatio.current !== ratio) {
      el.scrollLeft = (size.width * scale - el.clientWidth) / 2
    }
    previousRatio.current = ratio
    function measure() {
      if (el.clientWidth) setAvailable(el.clientWidth)
      setViewport({
        x: el.scrollLeft / scale,
        y: el.scrollTop / scale,
        width: Math.min(size.width, el.clientWidth / scale),
        height: Math.min(size.height, el.clientHeight / scale),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    el.addEventListener('scroll', measure)
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [ratio, scale, size.width, size.height])

  function zoom(delta: number) {
    const el = scroller.current!
    const next = Math.min(2, Math.max(0.5, scale + delta))
    if (next === scale) return
    center.current = {
      x: (el.scrollLeft + el.clientWidth / 2) / scale,
      y: (el.scrollTop + el.clientHeight / 2) / scale,
    }
    setScale(next)
  }
  function reset() {
    setScale(1)
    setResetSeq((seq) => seq + 1)
  }

  const locate = useEffectEvent((resetting: boolean) => {
    const el = scroller.current!
    const id = resetting ? (currentId ?? locateRequest?.id) : locateRequest?.id
    const target = nodes.find((item) => item.node.id === id)
    if (resetting && onReset) onReset()
    else if (resetting && !target) el.scrollTo((el.scrollWidth - el.clientWidth) / 2, 0)
    if (!target) return

    const card = (key: string) => el.querySelector<HTMLElement>(`[data-node="${CSS.escape(key)}"]`)
    const button = card(target.node.id)!
    button.removeAttribute('data-located')
    const bounds = button.getBoundingClientRect()
    if (!resetting || !onReset) {
      const node = target.node
      const owner =
        node.kind === 'choice-option' ? node.menu.id : node.kind === 'condition-branch' ? node.condition.id : node.id
      const parent = nodes.find((item) => item.node.id === owner)?.node
      const arms = parent?.kind === 'choice-menu' ? parent.options : parent?.kind === 'condition' ? parent.branches : []
      const family = [bounds]
      for (const { id } of arms) {
        const sibling = card(id)
        if (sibling) family.push(sibling.getBoundingClientRect())
      }
      const view = el.getBoundingClientRect()
      const left = Math.min(...family.map((r) => r.left))
      const right = Math.max(...family.map((r) => r.right))
      const bottom = Math.max(...family.map((r) => r.bottom))
      const midX = right - left + 12 <= el.clientWidth ? (left + right) / 2 : bounds.left + bounds.width / 2
      const height = bottom - bounds.top + 12 <= el.clientHeight ? bottom - bounds.top : bounds.height
      el.scrollBy(
        midX - view.left - el.clientWidth / 2,
        bounds.top - view.top - Math.max(6, (el.clientHeight - height) / 2),
      )
    }
    button.focus({ preventScroll: true })
    if (matchMedia('(prefers-reduced-motion: no-preference)').matches) button.setAttribute('data-located', '')
  })

  // Let the host's ResizeObserver commit measured card heights before reading
  // the destination. A re-render or a pan alone must never replay a command.
  const requestId =
    locateRequest && nodes.some((item) => item.node.id === locateRequest.id) ? locateRequest.id : undefined
  const seq = locateRequest?.seq
  const lastReset = useRef(0)
  useLayoutEffect(() => {
    const resetting = resetSeq !== lastReset.current
    if (!resetting && !requestId) return
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        lastReset.current = resetSeq
        locate(resetting)
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [requestId, seq, resetSeq])

  return (
    <section className="kg-chart" lang={locale} aria-label={t.chart}>
      <div className="kg-row kg-toolbar">
        <button type="button" aria-label={t.zoomOut} disabled={scale === 0.5} onClick={() => zoom(-0.25)}>
          <Minus />
        </button>
        <output>{scale * 100}%</output>
        <button type="button" aria-label={t.zoomIn} disabled={scale === 2} onClick={() => zoom(0.25)}>
          <Plus />
        </button>
        <button type="button" aria-label={t.reset} onClick={reset}>
          <Scan />
        </button>
        {!hideReadingLink && <a href={readingHref}>{t.reading}</a>}
        <Minimap
          {...{ nodes, size, viewport, currentId }}
          onNavigate={({ x, y }) => {
            const el = scroller.current!
            el.scrollTo(x * scale - el.clientWidth / 2, y * scale - el.clientHeight / 2)
          }}
        />
      </div>
      <p className="kg-sr" id={instructions}>
        {t.instructions}
      </p>
      <div
        className="kg-scroller"
        tabIndex={0}
        role="region"
        aria-label={t.chart}
        aria-describedby={instructions}
        ref={scroller}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey) return
          const el = event.currentTarget
          switch (event.key) {
            case 'ArrowUp':
              el.scrollBy(0, -80)
              break
            case 'ArrowDown':
              el.scrollBy(0, 80)
              break
            case 'ArrowLeft':
              el.scrollBy(-80, 0)
              break
            case 'ArrowRight':
              el.scrollBy(80, 0)
              break
            case '+':
            case '=':
              zoom(0.25)
              break
            case '-':
              zoom(-0.25)
              break
            case '0':
              reset()
              break
            default:
              return
          }
          event.preventDefault()
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || event.pointerType === 'touch' || (event.target as Element).closest('button')) return
          const el = event.currentTarget
          drag.current = { id: event.pointerId, x: event.clientX + el.scrollLeft, y: event.clientY + el.scrollTop }
          el.setPointerCapture(event.pointerId)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
        onPointerMove={(event) => {
          const start = drag.current
          if (start?.id === event.pointerId)
            event.currentTarget.scrollTo(start.x - event.clientX, start.y - event.clientY)
        }}
      >
        <div style={{ width: size.width * scale, height: size.height * scale, overflow: 'clip' }}>
          <div style={{ ...size, position: 'relative', transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            {drawing}
          </div>
        </div>
      </div>
    </section>
  )
}
