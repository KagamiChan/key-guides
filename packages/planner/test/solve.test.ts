import { expect, it } from 'vitest'
import { plan, replay, type PlannerGraph } from '../src/index.ts'

const graph: PlannerGraph = {
  game: 'test',
  build: 1,
  sha256: '',
  clearBits: {},
  routes: [],
  roots: { start: 0, later: 4 },
  rows: [
    { site: 'first', score: 0, children: [1, 3] },
    { site: 'trigger', score: 0, children: [3, 2] },
    { site: 'visit', score: 0, children: [3, 3] },
    { site: 'end', score: 0, children: [], carry: 'later' },
    { site: 'last', score: 0, children: [5, 5] },
    { site: 'exit', score: 0, children: [] },
  ],
  nodes: {
    first: { section: 'start', options: ['trigger', 'end'] },
    trigger: { section: 'start', options: ['end', 'visit'] },
    visit: { section: 'start', options: ['end', 'end'] },
    end: { section: 'start', marker: null },
    last: { section: 'later', options: ['exit', 'exit'] },
    exit: { section: 'later', marker: null },
  },
  events: {
    pick: { steps: [['trigger', 1]] },
    scene: {
      steps: [
        ['trigger', 1],
        ['visit', null],
      ],
    },
    across: {
      steps: [
        ['first', 1],
        ['last', 0],
      ],
    },
  },
  prior: { later: { across: { requires: [['first', 1]] } } },
}

it('keeps the full path to the exit while counting only picks up to the trigger', () => {
  const run = replay(graph, 'start', [])
  const { result } = plan(graph, run, 'pick')[0]!
  expect(result).toMatchObject({
    witness: [
      ['first', 0],
      ['trigger', 1],
      ['visit', 0],
    ],
    eventDoneAt: 2,
    exit: 'end',
  })
  expect(plan(graph, run, 'end')[0]!.result).not.toHaveProperty('eventDoneAt')
  const reached = replay(graph, 'start', result!.witness.slice(0, 2))
  expect(plan(graph, reached, 'pick')[0]!.result).toMatchObject({ eventDoneAt: 0, witness: [['visit', 0]] })
  expect(plan(graph, reached, 'scene')[0]!.result?.eventDoneAt).toBe(1)
})

it('counts from the rollback checkpoint and accepts either answer at a required visit', () => {
  const missed = replay(graph, 'start', [
    ['first', 0],
    ['trigger', 0],
  ])
  expect(plan(graph, missed, 'scene')[0]).toMatchObject({ keep: 1, result: { eventDoneAt: 2 } })
  const reached = replay(graph, 'start', [
    ['first', 0],
    ['trigger', 1],
    ['visit', 1],
  ])
  expect(plan(graph, reached, 'scene')[0]!.result).toMatchObject({ eventDoneAt: 0, witness: [] })
})

it('counts picks across a handoff and excludes prior chapter history from the remaining length', () => {
  const start = replay(graph, 'start', [])
  expect(plan(graph, start, 'across')[0]!.result).toMatchObject({
    eventDoneAt: 2,
    handoff: { after: 1, root: 'later' },
    exit: 'exit',
  })
  const later = replay(graph, 'later', [])
  expect(plan(graph, later, 'across')[0]!.result?.eventDoneAt).toBe(1)
  expect(plan(graph, later, 'across', [['first', 1]])[0]!.result?.eventDoneAt).toBe(1)
})
