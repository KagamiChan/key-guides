import { test, expect } from 'vitest'
import { backward, forward, replay, type PlannerGraph } from '../src/index.ts'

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
  expect(forward(graph, 1).pathTo(3)).toBeUndefined()
  expect(() => replay(graph, 0, [['b', 0]])).toThrow()
})
