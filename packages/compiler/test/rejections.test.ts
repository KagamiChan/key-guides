import { expect, test } from 'vitest'
import { backward, localize, parseSelectTemplate, type ReferencedTemplate } from '@key-guides/core'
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
  calendar: false,
  catalogHash: digest([]),
  achievements: [],
  saves: [],
}
const id = Object.keys(menus)[0]
const ref = { kind: 'choice' as const, id, index: 0 }
function note(template: ReferencedTemplate) {
  return () =>
    parseSelectTemplate(
      template,
      (r) => {
        if (r.id !== id) throw Error('Dangling')
        return { ref: r, section: 'all', label: localize(() => 'Link') }
      },
      (s) => s,
      [localize(() => menus[id].options[0].en), { zh: '去', en: 'Go', ja: '行く' }],
    )
}
test('rejects references that cannot produce the same linked facts in every language', () => {
  const text = localize(() => '{0}')
  expect(note({ text, refs: [ref, { ...ref, index: 1 }] })).toThrow(/Unused/)
  expect(note({ text: localize(() => '{9}'), refs: [ref] })).toThrow(/out of range/)
  expect(note({ text: { ...text, ja: '{0}{0}' }, refs: [ref] })).toThrow(/mismatch/)
  expect(note({ text: localize(() => '{0} #123'), refs: [ref] })).toThrow(/literal/)
  expect(note({ text: { ...text, en: menus[id].options[0].en + ' {0}' }, refs: [ref] })).toThrow(/Copied/)
  expect(note({ text: { ...text, zh: '这里的“去” {0}' }, refs: [ref] })).toThrow(/Copied/)
  expect(note({ text: { ...text, zh: '过去的回忆 {0}', en: 'Going home {0}' }, refs: [ref] })).not.toThrow()
  expect(note({ text: { ...text, en: 'January 7 {0}' }, refs: [ref] })).toThrow(/date/)
})
test('notes bind to a real owner once per distinct aside', () => {
  const aside = {
    owner: { kind: 'menu' as const, id },
    section: 'all',
    template: { text: localize(() => '{0}'), refs: [ref] },
  }
  expect(() => compile({ ...policy, notes: [{ ...aside, section: 'missing' }] })).toThrow(/Unknown section/)
  expect(() =>
    compile({ ...policy, notes: [{ ...aside, template: { ...aside.template, refs: [{ ...ref, id: 'missing' }] } }] }),
  ).toThrow(/Dangling/)
  expect(() => compile({ ...policy, notes: [aside, structuredClone(aside)] })).toThrow(/Duplicate note/)
  const second = { ...aside, template: { ...aside.template, text: localize(() => '{0}!') } }
  const node = compile({ ...policy, notes: [aside, second] }).sections[0].nodes.find((n) => n.id === id)!
  expect(node.details.filter((d) => d.source === 'editorial')).toHaveLength(2)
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

test('non-root suffix advice cannot be smuggled into certified futures', () => {
  const { rows, roots } = facts.plannerGraph
  const goal = facts.terminals.find((t) => t.site === 'seen241+354840')!.site
  const distances = backward(facts.plannerGraph, goal).distance
  const i = rows.findIndex(
    (r, i) =>
      !roots.some((root) => root.row === i) &&
      r.children.some((j) => Number.isFinite(distances[j]) && distances[j] + 1 > distances[i]),
  )
  expect(i).toBeGreaterThanOrEqual(0)
  const pick = rows[i].children.findIndex((j) => Number.isFinite(distances[j]) && distances[j] + 1 > distances[i])
  for (const extra of [{ mandatory: true }, { nextPick: pick }]) {
    const corrupt = structuredClone(facts)
    Object.assign(corrupt.guidance.nodes[i], extra)
    expect(() => load(policy, { ...input, facts: corrupt })).toThrow(/mandatory|nextPick/)
  }
})
