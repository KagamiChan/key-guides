import { useEffect, useRef, useState } from 'react'
import type { SectionArtifact } from '@key-guides/core'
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
  const { cards, edges } = section
  const byId = new Map(cards.map((c) => [c.id, c]))
  const width = Math.max(...cards.map((c) => c.x + c.width)) + 48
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
      <div className="mb-2 flex items-center gap-2 tabular-nums">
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
          if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest('button')) return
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
              {edges.map(({ from, to, track, kind }, i) => {
                const a = byId.get(from)!,
                  b = byId.get(to)!
                const x = a.x + 24 + a.width / 2,
                  y = a.y + 24 + a.height,
                  end = b.x + 24 + b.width / 2
                const mid = y + 10 + (track % 8) * 4
                const active = traversed?.has(from + '>' + to)
                const detour = b.rank > a.rank + 1 ? ' H' + (width - 10 - (track % 10)) + ' V' + (b.y + 12) : ''
                return (
                  <path
                    key={i}
                    d={'M' + x + ' ' + y + ' V' + mid + detour + ' H' + end + ' V' + (b.y + 24)}
                    fill="none"
                    stroke={active ? 'var(--accent)' : 'var(--wire)'}
                    strokeWidth={active ? 4 : 1.5}
                    strokeDasharray={kind === 'requires' ? '5 3' : undefined}
                  />
                )
              })}
            </svg>
            {cards.map((c) => (
              <div key={c.id} id={c.id} className="absolute" style={{ left: c.x + 24, top: c.y + 24 }}>
                <FlowchartNodeCard
                  guide={guide}
                  node={guide.nodes.get(c.id)!}
                  open={open}
                  selected={c.id === current || c.id === locate?.id}
                />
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
