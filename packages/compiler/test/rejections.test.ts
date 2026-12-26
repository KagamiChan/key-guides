import { expect, test } from 'vitest'
import { localize, type ReferencedTemplate } from '@key-guides/core'
import { compile } from '../src/compile.ts'
import { digest, load, readInputs, type GamePolicy, type Facts } from '../src/source.ts'
import { verifyPlanner } from '../src/verify.ts'

const input = readInputs('.', 'AIR')
const facts = input.facts as Facts
const graph = input.graph as { nodes: Record<string, { scene: string }> }
const menus = input.menus as Record<string, { options: { en: string }[] }>
const scenes = [...new Set(Object.values(graph.nodes).map((n) => n.scene))]
const policy: GamePolicy = {
  game: facts.build.game,
  evidenceHash: digest(Object.values(input)),
  sections: [{ id: 'all', chapter: 'All', scenes }],
  routes: [],
  clearBits: {},
  calendar: [],
  achievements: [],
  saves: [],
}
const id = Object.keys(menus)[0]
const ref = { kind: 'choice' as const, id, index: 0 }
function note(template: ReferencedTemplate, section = 'all') {
  return () => compile({ ...policy, notes: [{ owner: { kind: 'menu', id }, section, template }] })
}
test('rejects references that cannot produce the same linked facts in every language', () => {
  const text = localize(() => '{0}')
  expect(note({ text, refs: [{ ...ref, id: 'absent' }] })).toThrow(/Dangling/)
  expect(note({ text, refs: [ref, { ...ref, index: 1 }] })).toThrow(/Unused/)
  expect(note({ text: localize(() => '{9}'), refs: [ref] })).toThrow(/out of range/)
  expect(note({ text: { ...text, ja: '{0}{0}' }, refs: [ref] })).toThrow(/mismatch/)
  expect(note({ text: localize(() => '{0} #123'), refs: [ref] })).toThrow(/literal/)
  expect(note({ text: { ...text, en: menus[id].options[0].en + ' {0}' }, refs: [ref] })).toThrow(/Copied/)
  expect(note({ text, refs: [ref] }, 'missing')).toThrow(/Unknown section/)
})
test('one physical node cannot be assigned to multiple sections', () => {
  expect(() =>
    compile({ ...policy, sections: [...policy.sections, { id: 'second', chapter: 'Other', scenes: [scenes[0]] }] }),
  ).toThrow(/Duplicate node owner/)
})
test('a valid-looking menu cannot replace a certified skip destination', () => {
  const corrupt = structuredClone(facts)
  const cut = corrupt.skipCauses.find((c) => c.root === undefined && c.target !== id)!
  cut.target = id
  expect(() => load(policy, { ...input, facts: corrupt })).toThrow(/Invalid skip target/)
})
test('a necessary answer cannot also be declared a bypass', () => {
  const corrupt = structuredClone(facts)
  const cut = corrupt.skipCauses.find((c) => c.root !== undefined)!
  if (!('not' in cut.when) || !('all' in cut.when.not.child)) throw Error('Missing entrance')
  const pick = cut.when.not.child.all.children[0]
  if (!('picked' in pick)) throw Error('Missing pick')
  cut.bypasses.push(pick)
  expect(() => verifyPlanner(corrupt)).toThrow(/bypass/)
})
test('the build and evidence bind the full export, not just its shape', () => {
  const corrupt = structuredClone(facts)
  corrupt.build.sha256 = '0'.repeat(64)
  expect(() => load(policy, { ...input, facts: corrupt })).toThrow(/Lean build/)
  const menus = structuredClone(input.menus) as Record<string, { date: { day: number } }>
  menus[id].date.day = menus[id].date.day === 1 ? 2 : 1
  expect(() => load(policy, { ...input, menus })).toThrow(/Unverified evidence/)
})
test('independent forward and backward checks reject a forged shortest plan or fork', () => {
  const corrupt = structuredClone(facts)
  const path = corrupt.guidance.plans.find((p) => p.witness.length)!
  path.witness.pop()
  expect(() => verifyPlanner(corrupt)).toThrow(/disagreement/)
  const { handoff } = load(policy, input)
  const other = structuredClone(facts)
  other.guidance.nodes.find((n) => n.effect === 'carry_fork')!.effect = 'no_exit_change'
  expect(() => verifyPlanner(other, handoff)).toThrow(/outcome/)
})
