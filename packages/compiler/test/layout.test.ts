import { expect, test } from 'vitest'
import { localize, type GuideNode } from '@key-guides/core'
import { layout, type Edge } from '../src/layout.ts'

const edge = (from: string, to: string, port = 0): Edge => ({ from, to, port, kind: 'flow' })
const base = { label: localize(() => 'x'), details: [] }
const nodes: GuideNode[] = [
  { ...base, id: 'm', kind: 'menu', options: ['a', 'b'], date: { day: 1 } },
  ...['a', 'b'].map((id, index) => ({ ...base, id, kind: 'option' as const, menu: 'm', index })),
  { ...base, id: 'end', kind: 'ending', name: 'end', full: base.label },
]
test('ports and cycles are checked before routing', () => {
  expect(() => layout(nodes, [edge('m', 'b', 2)])).toThrow(/port/)
  expect(() => layout(nodes, [edge('a', 'b'), edge('b', 'a')])).toThrow(/Cyclic/)
})

test('a horizontal exit clears the tallest sibling even on a short card', () => {
  const result = layout(nodes, [edge('m', 'a'), edge('m', 'b', 1), edge('a', 'end')], (node) => ({
    width: 220,
    height: node.id === 'b' ? 180 : 50,
  }))
  const b = result.cards.find((c) => c.id === 'b')!
  expect(result.edges[2].points[1][1]).toBeGreaterThan(b.y + b.height)
})
test('more than ten simultaneous detours have distinct departure, return and vertical lanes', () => {
  const starts = Array.from({ length: 12 }, (_, i) => ({
    ...base,
    kind: 'option' as const,
    id: 's' + i,
    index: i,
    menu: 'menu',
  }))
  const { edges } = layout(
    [...starts, ...nodes],
    [...starts.map((s) => edge(s.id, 'end')), edge('m', 'a'), edge('m', 'b', 1), edge('b', 'end')],
  )
  const runs = edges.slice(0, starts.length)
  for (const [point, axis] of [
    [1, 1],
    [2, 0],
    [3, 1],
  ])
    expect(new Set(runs.map((e) => e.points[point][axis])).size).toBe(starts.length)
})
