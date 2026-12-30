import { test, expect } from 'vitest'
import { forward, replay, type PlannerGraph } from '../src/index.ts'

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

test('forward paths and replay respect the selected root', () => {
  expect(forward(graph, 0).pathTo(3)).toEqual([['a', 1]])
  expect(forward(graph, 1).pathTo(3)).toBeUndefined()
  expect(() => replay(graph, 0, [['b', 0]])).toThrow()
})
