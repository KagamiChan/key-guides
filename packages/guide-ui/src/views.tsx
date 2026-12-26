import { useEffect, useRef, useState } from 'react'
import { continuationWidth, type SectionArtifact } from '@key-guides/core'
import { m } from '@key-guides/web-kit/i18n'
import { FlowchartNodeCard, NodeDetailPanel, type Navigation } from './nodes.tsx'
type View = Navigation & { section: SectionArtifact }
export function FlowchartView({
  guide,
  section,
  open,
  traversed,
  current,
  locate,
}: View & { traversed?: ReadonlySet<string>; current?: string; locate?: { id: string } }) {
  const [scale, zoom] = useState(1)
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const { cards } = section
  const visible = guide.edges(section)
  const links = Map.groupBy(
    visible.filter(({ edge }) => 'section' in edge),
    ({ edge }) => edge.from,
  )
  const byId = new Map(cards.map((c) => [c.id, c]))
  const width =
    Math.max(
      ...cards.map((c) => c.x + c.width + (links.get(c.id)?.length ?? 0) * continuationWidth),
      ...section.edges.flatMap((e) => e.points.map(([x]) => x)),
    ) + 48
  const height = Math.max(...cards.map((c) => c.y + c.height)) + 48
  const opts = { locale: guide.locale }
  function center(id: string) {
    const el = viewport.current
    const card = byId.get(id)
    if (!el || !card) return
    el.scrollTo({
      left: (card.x + 24 + card.width / 2) * scale - el.clientWidth / 2,
      top: (card.y + 24 + card.height / 2) * scale - el.clientHeight / 2,
    })
  }
  useEffect(() => {
    if (locate) center(locate.id)
  }, [locate, scale])
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2 tabular-nums">
        <button
          className="kg-button"
          aria-label={m.ui_zoom_out({}, opts)}
          disabled={scale <= 0.5}
          onClick={() => zoom(scale - 0.25)}
        >
          −
        </button>
        <button className="kg-button" onClick={() => zoom(1)}>
          {scale * 100}%
        </button>
        <button
          className="kg-button"
          aria-label={m.ui_zoom_in({}, opts)}
          disabled={scale >= 2}
          onClick={() => zoom(scale + 0.25)}
        >
          +
        </button>
        {visible.some((v) => v.conditional) && <small>┄ {m.ui_conditional({}, opts)}</small>}
        {current && byId.has(current) && (
          <button className="kg-button" onClick={() => center(current)}>
            {m.ui_locate({}, opts)} {guide.label(current)}
          </button>
        )}
      </div>
      <div
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label={m.ui_chart({}, opts)}
        className="kg-map h-[65dvh] overflow-auto rounded-xl border lg:h-[75dvh]"
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest('button,a')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX + e.currentTarget.scrollLeft, y: e.clientY + e.currentTarget.scrollTop }
        }}
        onPointerMove={(e) => {
          if (drag.current) e.currentTarget.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        <div className="overflow-clip" style={{ width: width * scale, height: height * scale }}>
          <div className="relative origin-top-left" style={{ width, height, transform: 'scale(' + scale + ')' }}>
            <svg width={width} height={height} className="absolute" aria-hidden>
              <g transform="translate(24 24)">
                {visible.map(({ edge, conditional }) => {
                  if (!('points' in edge)) return null
                  const { from, to, points, kind } = edge
                  const active = traversed?.has(from + '>' + to)
                  return (
                    <polyline
                      key={from + '>' + to}
                      data-from={from}
                      data-to={to}
                      data-conditional={conditional}
                      points={points.map((point) => point.join(',')).join(' ')}
                      fill="none"
                      stroke={active ? 'var(--accent)' : 'var(--wire)'}
                      strokeWidth={active ? 4 : 1.5}
                      strokeDasharray={conditional ? '2 5' : kind === 'requires' ? '5 3' : undefined}
                    />
                  )
                })}
              </g>
            </svg>
            {cards.map((c) => (
              <div key={c.id} id={c.id} className="absolute" style={{ left: c.x + 24, top: c.y + 24 }}>
                <FlowchartNodeCard
                  guide={guide}
                  node={guide.nodes.get(c.id)!}
                  open={open}
                  selected={c.id === current || c.id === locate?.id}
                />
                {links.get(c.id)?.map(({ edge, conditional }, i) => (
                  <a
                    key={edge.to}
                    className="kg-chip absolute top-0 w-36"
                    style={{ left: c.width + 8 + i * continuationWidth }}
                    href={guide.href(guide.link(edge.to))}
                  >
                    {conditional && m.ui_conditional({}, opts)} → {guide.titles.get(guide.manifest.owners[edge.to])}
                    {guide.nodes.has(edge.to) && guide.sep + guide.label(edge.to)}
                  </a>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
export function ChapterReadingView({
  guide,
  section,
  open,
  pin,
  setPin,
}: View & { pin: string; setPin: (id: string) => void }) {
  const label = m.ui_pin({}, { locale: guide.locale })
  return (
    <div className="mx-auto max-w-2xl divide-y">
      {pin && guide.nodes.has(pin) && (
        <button className="kg-chip" onClick={() => document.getElementById(pin)?.scrollIntoView()}>
          {label}
          {guide.sep}
          {guide.label(pin)}
        </button>
      )}
      {section.nodes.map((node) => (
        <section key={node.id} id={node.id} className="scroll-mt-20 py-7">
          <button
            className="kg-button float-right"
            aria-pressed={pin === node.id}
            onClick={() => setPin(pin === node.id ? '' : node.id)}
          >
            {label}
          </button>
          <NodeDetailPanel guide={guide} node={node} open={open} />
        </section>
      ))}
    </div>
  )
}
