import { expect, test } from 'vitest'
import {
  endingGuidance,
  endingStep,
  entryRequirements,
  recovery,
  replay,
  suffixPlan,
  type PickStep,
} from '@key-guides/core'
import { project } from '../src/compile.ts'
import { load, readInputs } from '../src/source.ts'
import { verifyPlanner } from '../src/verify.ts'

const air = load({ game: 'AIR', calendar: false }, readInputs('.', 'AIR'))
const kanon = load({ game: 'Kanon', calendar: true }, readInputs('.', 'Kanon'))
const publications = [project(air), project(kanon)]
for (const [game, exit, menu, bad] of [
  [0, 'seen501+483426', 'seen501+330448', 0],
  [1, 'seen401+340446', 'seen166+37308', 1],
] as const) {
  const { planner: p, manifest } = publications[game]
  const { graph, guidance } = p
  const { plan } = guidance.targets.find((t) => t.root === 0 && guidance.plans[t.plan].exit === exit)!
  const { witness, required } = guidance.plans[plan]
  const index = witness.findIndex(([id]) => id === menu)
  const before = witness.slice(0, index)
  const { row } = replay(graph, 0, before)
  test(manifest.game + ' rejects a losing sibling despite the existence of a global bypass', () => {
    expect(required).not.toContainEqual([menu, 1 - bad])
    expect(endingGuidance(p, exit)[0].steps[index].status).toBe('forced')
    expect(endingStep(p, row, exit, bad, required)).toBe('trap')
    const { nodes } = guidance
    const facts = structuredClone([air, kanon][game].facts)
    const node = facts.guidance.nodes[row]
    node.next[nodes[row].reachable.exits.indexOf(exit)] = bad
    expect(() => verifyPlanner(facts)).toThrow(/continuation/)
    node.next = nodes[row].next
    node.changes.exits = false
    expect(() => verifyPlanner(facts)).toThrow(/outcome mismatch/)
  })

  test(manifest.game + ' a loss and the nearest earlier save each supply a playable repair', () => {
    const picks: PickStep[] = [...before, [menu, bad]]
    let { row: later } = replay(graph, 0, picks)
    while (graph.rows[later].children.length) {
      picks.push([graph.rows[later].site, 0])
      later = graph.rows[later].children[0]
    }
    const { loss, save } = recovery(p, exit, { root: 0, picks })!
    expect(loss).toMatchObject({ step: index, menu, alternative: 1 - bad })
    expect(save?.step).toBeLessThan(index)
    for (const chance of [loss, save!]) {
      const fixed: PickStep[] = [...picks.slice(0, chance.step), [chance.menu, chance.alternative]]
      const suffix = suffixPlan(p, 0, replay(graph, 0, fixed).row, exit)!
      expect(replay(graph, 0, [...fixed, ...suffix.witness]).site).toBe(exit)
    }
    // Independent forward replay from every declared save, including later dead ones.
    const candidates = picks.flatMap(([site, j], i) => {
      const { row } = replay(graph, 0, picks.slice(0, i))
      if (!p.saves.some((s) => s.menu === site && s.rows.includes(row))) return []
      return graph.rows[row].children.some(
        (child, k) => k !== j && guidance.nodes[child].reachable.exits.includes(exit),
      )
        ? [i]
        : []
    })
    expect(save!.step).toBe(candidates.at(-1))
    expect(recovery(p, exit, { root: 0, picks: witness })).toBeUndefined()
    expect(() => recovery(p, exit, { root: 0, picks: [[menu, bad]] })).toThrow(/prefix/)
  })
}

test('only the post-answer epoch reaches the displayed AIR destination', () => {
  const edges = publications[0].sections.flatMap((s) => [...s.edges, ...s.links])
  for (const [id, target, live] of [
    ['seen230+317108:0', 'seen230+11592', false],
    ['seen501+330448:1', 'seen501+305410', false],
    ['seen501+292662:2', 'seen501+305410', true],
  ] as const) {
    expect(edges.some((e) => e.from === id && e.to === target)).toBe(live)
    const facts = structuredClone(air.facts)
    const arm = facts.phaseArms.find((a) => a.pick.join(':') === id)!
    arm.later = !arm.later
    expect(() => project({ ...air, facts })).toThrow(/post-answer phase/)
  }
})

test('a decision cannot drop an exit or move the points check to another answer', () => {
  const airFacts = structuredClone(air.facts)
  const split = airFacts.splits[0]
  split.otherwise = split.cases[0].target
  expect(() => project({ ...air, facts: airFacts })).toThrow(/decision destinations/)
  const facts = structuredClone(kanon.facts)
  const check = facts.splits.flatMap((s) => s.cases).find((c) => c.minimum === 15)!
  check.picks[0][1] = 0
  expect(() => project({ ...kanon, facts })).toThrow(/score guard/)
})

test('no missing or extra clear bits for endings or event derivatives', () => {
  const p = publications[1].planner
  const goal = 'seen248+235764'
  expect(entryRequirements(p, goal, 0).map((a) => a.exit)).toEqual(['seen288+385918'])
  expect(entryRequirements(p, goal, 2)).toEqual([])
  expect(
    p.events
      .filter((e) => e.requiredBits.length)
      .map((e) => e.requiredBits)
      .sort(),
  ).toEqual([[0], [1]])
  const facts = structuredClone(kanon.facts)
  facts.guidance.requiredBits[goal] = []
  expect(() => verifyPlanner(facts)).toThrow(/entry requirements/)
  facts.events.find((e) => e.requiredBits.length)!.requiredBits = []
  expect(() => verifyPlanner(facts)).toThrow(/entry requirements for (makoto-breakfast|sayuri-past)/)
})
