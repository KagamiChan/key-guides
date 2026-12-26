import { expect, test } from 'vitest'
import { localize, type GuideNode } from '@key-guides/core'
import { layout, restoreJoins, type Edge } from '../src/layout.ts'

const edge = (from: string, to: string, port = 0): Edge => ({ from, to, port, kind: 'flow' })
const base = { label: localize(() => 'x'), details: [] }
const nodes: GuideNode[] = [
  { ...base, id: 'm', kind: 'menu', options: ['a', 'b'], date: { day: 1 } },
  ...['a', 'b'].map((id, index) => ({ ...base, id, kind: 'option' as const, menu: 'm', index })),
  { ...base, id: 'end', kind: 'ending', marker: null },
]
test('join chains retain choice order and paths sharing ranks have distinct tracks', () => {
  const edges = restoreJoins(
    [edge('m', 'a'), edge('m', 'b', 1), edge('a', 'join'), edge('b', 'next')],
    new Map([
      ['join', 'next'],
      ['next', 'end'],
    ]),
  )
  const { cards, edges: routed } = layout(nodes, edges, () => ({ width: 330, height: 100 }))
  expect(routed.slice(2).map((e) => [e.from, e.to])).toEqual([
    ['a', 'end'],
    ['b', 'end'],
  ])
  expect(cards.at(-1)?.rank).toBe(2)
  expect(cards[2].x).toBeGreaterThanOrEqual(cards[1].x + 330)
  expect(routed[2].track).not.toBe(routed[3].track)
  expect(() => layout(nodes, [edge('m', 'b', 2)])).toThrow(/port/)
  expect(() => layout(nodes, [edge('a', 'b'), edge('b', 'a')])).toThrow(/Cyclic/)
})
