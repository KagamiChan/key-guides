import { compile } from '@key-guides/compiler'
import { air } from '@key-guides/air'
import { kanon } from '@key-guides/kanon'
import { nodeSchema, type SectionArtifact } from '@key-guides/core'
import assert from 'node:assert/strict'

function auditGeometry({ cards, edges }: SectionArtifact) {
  const segments = edges.flatMap((edge) =>
    edge.points.slice(1).map(([x, y], i) => {
      const [a, b] = edge.points[i]
      assert((x === a) !== (y === b), 'Expected nonempty orthogonal segment')
      const vertical = x === a
      const [lo, hi] = vertical ? [Math.min(y, b), Math.max(y, b)] : [Math.min(x, a), Math.max(x, a)]
      const axis = vertical ? x : y
      for (const card of cards) {
        if (card.id === edge.from || card.id === edge.to) continue
        const [u, v, w, h] = vertical
          ? [card.x, card.y, card.width, card.height]
          : [card.y, card.x, card.height, card.width]
        assert(!(u < axis && axis < u + w && lo < v + h && hi > v), edge.from + ' → ' + edge.to + ' crosses ' + card.id)
      }
      return { edge, lo, hi, axis, vertical }
    }),
  )
  for (const group of Map.groupBy(segments, (s) => s.vertical + ':' + s.axis).values()) {
    for (const [i, a] of group.entries())
      for (const b of group.slice(i + 1)) {
        if ([a.edge.from, a.edge.to].some((id) => id === b.edge.from || id === b.edge.to)) continue
        assert(a.hi <= b.lo || b.hi <= a.lo, 'Overlapping paths from ' + a.edge.from + ' and ' + b.edge.from)
      }
  }
}

for (const policy of [air, kanon]) {
  const { sections, planner } = compile(policy)
  for (const s of sections) auditGeometry(s)
  const nodes = sections.flatMap((s) => s.nodes)
  assert.deepEqual(
    nodes
      .filter((n) => n.kind === 'event')
      .map((n) => n.id)
      .sort(),
    planner.events.map((e) => e.id).sort(),
    'Published events must match the certified planner',
  )
  const counts = Object.fromEntries(
    nodeSchema.options.map((o) => {
      const kind = o.shape.kind.value
      const count = nodes.filter((n) => n.kind === kind).length
      assert(count > 0, kind)
      return [kind, count]
    }),
  )
  const forks = new Set<string>()
  for (const save of planner.saves)
    if (save.kind === 'compare') {
      for (const row of save.rows) {
        const changes = planner.guidance.nodes[row].changes
        assert(changes[save.dimension])
        forks.add([changes.exits && 'exits', changes.carry && 'carry'].filter(Boolean).join('+'))
      }
    }
  assert(forks.has('exits'))
  const labels = nodes.filter((n) => n.kind === 'option')
  for (const n of nodes)
    for (const d of n.details)
      if (d.source === 'editorial')
        for (const lang of ['zh', 'en', 'ja'] as const)
          for (const part of d.content[lang])
            if (typeof part === 'string' && labels.some((l) => part.includes(l.label[lang])))
              console.warn('Review overlap', n.id, lang)
  console.log(policy.game, sections.length, 'sections', counts, [...forks])
}
