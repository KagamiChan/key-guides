import { test, expect } from 'vitest'
import { backward, forward, replay, resume, routeWarning, possibleRoots, type PlannerGraph } from '../src/index.ts'

const graph: PlannerGraph = {
  roots: [
    { scene: 'start', entry: 0, row: 0, history: 0 },
    { scene: 'start', entry: 0, row: 1, history: 1 },
  ],
  rows: [
    { site: 'a', children: [2, 3] },
    { site: 'a', children: [4, 2] },
    { site: 'b', children: [5, 4] },
    { site: 'extra', children: [6, 4] },
    { site: 'detour', children: [7, 7] },
    { site: 'goal', children: [] },
    { site: 'b', children: [5, 4] },
    { site: 'lost', children: [] },
  ],
  scores: [],
  heard: [],
}

test('necessity spans occurrences and includes non-shortest alternatives', () => {
  const solver = backward(graph, 'goal')
  const plan = solver.plan(0)!
  expect(plan.witness).toEqual([
    ['a', 0],
    ['b', 0],
  ])
  expect(plan.required).toEqual([['b', 0]])
  expect(solver.classify(0, 0)).toBe('optional')
  expect(solver.classify(1, 1)).toBe('required')
  expect(solver.classify(1, 0)).toBe('trap')
  expect(solver.classify(4, 0)).toBe('unreachable')
  expect(forward(graph, 1).pathTo(3)).toBeUndefined()
  expect(routeWarning(graph, [0, 1], 0, ['goal'])).toBe('risk')
  expect(routeWarning(graph, [1], 0, ['goal'])).toBe('loss')
  expect(() => replay(graph, 0, [['b', 0]])).toThrow()
})
test('neither a checklist nor a suggested path confirms a history', () => {
  const checklist = new Set(['goal'])
  expect(resume(graph, { checklist, history: { kind: 'unknown' } })).toEqual({ kind: 'unknown' })
  expect(resume(graph, { checklist, history: { kind: 'inferred', root: 0, picks: [['a', 1]] } })).toMatchObject({
    kind: 'inferred',
    site: 'extra',
  })
  expect(possibleRoots(graph, 'start', new Map([[1, false]]))).toEqual([0])
})
