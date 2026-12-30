import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { eventMonitor, backward, localize, parseSelectTemplate, type ReferencedTemplate } from '@key-guides/core'
import { project } from '../src/compile.ts'
import { parseJson, currentCertificate, digest, verifierInputs } from '../src/certificate.ts'
import { load, readInputs, type GamePolicy, type Facts } from '../src/source.ts'
import { verifyPlanner } from '../src/verify.ts'

const input = readInputs('.', 'AIR')
const facts = input.facts as Facts
const menus = input.menus as Record<string, { options: { en: string }[] }>
const policy: GamePolicy = { game: 'AIR', calendar: false }
const guide = input.guide as {
  sections: { id: string; scenes: string[] }[]
  endings: Record<string, unknown>
  saves: Record<string, unknown>
}
const en = input.locales.en as { routes: Record<string, string>; events: Record<string, unknown> }

test('requires editorial review when two localized event names trade places', () => {
  const [a, b] = facts.events.map((event) => event.id)
  const events = { ...en.events, [a]: en.events[b], [b]: en.events[a] }
  expect(() => load(policy, { ...input, locales: { ...input.locales, en: { ...en, events } } })).toThrow(
    /Reviewed event binding/,
  )
})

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
test('note references and placeholder coverage are checked after resolving the owner', () => {
  const note = { owner: { kind: 'menu', id }, visibility: 'open', selectRefs: [ref] }
  function build(aside = note, ja = '{0}') {
    const source = {
      ...input,
      guide: { ...guide, notes: { aside } },
      locales: {
        zh: { ...(input.locales.zh as object), notes: { aside: '{0}' } },
        en: { ...en, notes: { aside: '{0}' } },
        ja: { ...(input.locales.ja as object), notes: { aside: ja } },
      },
    }
    return project(load(policy, source))
  }
  expect(() => build({ ...note, selectRefs: [{ ...ref, id: 'seen050+14070' }] })).toThrow(/Dangling/)
  expect(() => build(note, 'missing')).toThrow(/placeholder mismatch/)
  const pub = build()
  const owner = pub.sections.flatMap((s) => s.nodes).find((n) => n.id === id)!
  expect(owner.details.filter((d) => d.source === 'editorial')).toHaveLength(1)
})
test('one physical node cannot be assigned to multiple sections', () => {
  const sections = [...guide.sections, { id: 'second', scenes: [guide.sections[0].scenes[0]] }]
  expect(() => load(policy, { ...input, guide: { ...guide, sections } })).toThrow(/Duplicate node owner/)
})
test('duplicate JSON members, including escapes, cannot disappear during parsing', () => {
  expect(() => parseJson('{"a":[{"name":"x","n\\u0061me":"y"}]}')).toThrow(/Duplicate JSON key/)
})
test('Lake dependency changes invalidate the certificate', () => {
  const root = mkdtempSync(join(tmpdir(), 'verifier-'))
  try {
    mkdirSync(join(root, 'formal'))
    const manifest = join(root, 'formal/lake-manifest.json')
    writeFileSync(manifest, '{"packages":[]}')
    const { hash } = verifierInputs(root)
    writeFileSync(manifest, '{"packages":[{"name":"example"}]}')
    expect(verifierInputs(root).hash).not.toBe(hash)
  } finally {
    rmSync(root, { recursive: true })
  }
})

test('the certificate cache rejects input drift and modified output', () => {
  const AIR = { build: 1 },
    Kanon = { build: 2 }
  const value = { schema: 1, inputs: 'a', output: digest([AIR, Kanon]), AIR, Kanon }
  expect(currentCertificate(value, 'a')).toBe(true)
  expect(currentCertificate(value, 'b')).toBe(false)
  expect(currentCertificate({ ...value, Kanon: AIR }, 'a')).toBe(false)
})
test('two exits on the same route cannot exchange reviewed identities', () => {
  const endings = { ...guide.endings }
  const a = 'seen241+289008',
    b = 'seen241+354840'
  ;[endings[a], endings[b]] = [endings[b], endings[a]]
  expect(() => load(policy, { ...input, guide: { ...guide, endings } })).toThrow(/Reviewed exit/)
  delete endings[a]
  expect(() => load(policy, { ...input, guide: { ...guide, endings } })).toThrow(/Exit inventory/)
})
test('a translation edit cannot reroute a choice or change the plan', () => {
  const edit = (routes: Record<string, string>) =>
    load(policy, { ...input, locales: { ...input.locales, en: { ...en, routes } } })
  expect(() => edit({ ...en.routes, orphan: 'Unused' })).toThrow(/Locale route/)
  expect(() => edit({ ...en.routes, misuzu: ' ' })).toThrow()
  const original = project(load(policy, input))
  const renamed = project(edit({ ...en.routes, misuzu: 'Another title' }))
  expect(renamed.manifest.hash).not.toBe(original.manifest.hash)
  expect(renamed.manifest.owners).toEqual(original.manifest.owners)
  expect(renamed.planner).toEqual(original.planner)
})
test('rejects missing or reordered external boundaries and altered chapter admission', () => {
  for (const gaps of [facts.gaps.slice(0, -1), facts.gaps.toReversed()])
    expect(() => load(policy, { ...input, facts: { ...facts, gaps } })).toThrow(/gaps/)
  const chapterUnlocks = structuredClone(facts.chapterUnlocks)
  chapterUnlocks[0].flags[0] = chapterUnlocks[1].flags[0]
  expect(() => load(policy, { ...input, facts: { ...facts, chapterUnlocks } })).toThrow(/Chapter admission/)
})
test('native request status depends on marker evidence', () => {
  const native = structuredClone(input.native) as { trophies: { story: number[] } }
  native.trophies.story.pop()
  expect(() => load(policy, { ...input, native })).toThrow(/Native trophy markers/)
  const source = load(policy, input)
  const { achievements } = project(source).manifest
  expect(achievements.filter((a) => a.status === 'native_request_checked')).toHaveLength(15)
})
test('catalog keys are pinned independently of evidence and cannot assert ownership', () => {
  const catalog = structuredClone(input.catalog) as { apiKey: string }[]
  ;[catalog[0].apiKey, catalog[1].apiKey] = [catalog[1].apiKey, catalog[0].apiKey]
  expect(() => load(policy, { ...input, catalog })).toThrow(/catalog/)
  Object.assign(catalog[0], { status: 'external' })
  expect(() => load(policy, { ...input, catalog })).toThrow(/status/)
  const vm = structuredClone(input.vm) as { markers: number[][]; with_carry: { guard_arms: number } }
  vm.with_carry.guard_arms--
  expect(() => load(policy, { ...input, vm })).toThrow(/guard arms/)
  vm.with_carry.guard_arms++
  vm.markers[0][2] = vm.markers[1][2]
  expect(() => load(policy, { ...input, vm })).toThrow(/Duplicate marker/)
})
test('save comparisons need a witnessed difference in the requested scope', () => {
  const change = (at: string, entry: string) =>
    load(policy, {
      ...input,
      guide: {
        ...guide,
        saves: {
          fork: {
            at,
            scope: { kind: 'episode', entry },
            kind: 'compare',
            dimension: 'exits',
            goals: [],
            timing: 'beforeAnswer',
          },
        },
      },
    })
  expect(() => change('seen230+93886', 'seen170')).toThrow(/No comparison/)
  expect(() => change('seen230+317108', 'seen163')).toThrow(/Unreachable save/)
})
test('a valid-looking menu cannot replace a certified skip destination', () => {
  const corrupt = structuredClone(facts)
  const cut = corrupt.skipCauses.find((c) => !('root' in c) && c.target !== id)!
  cut.target = id
  expect(() => load(policy, { ...input, facts: corrupt })).toThrow(/Invalid skip target/)
})
test('a condition cannot swap its reader answers or skip a checkpoint', () => {
  const corrupt = structuredClone(facts)
  const partition = corrupt.conditions.find((p) => p.steps[0].site === 'seen170+109764')!
  const step = partition.steps[0]
  step.yesPass = true
  expect(() => load(policy, { ...input, facts: corrupt })).toThrow(/polarity/)
  step.yesPass = false
  partition.outcomes.pop()
  expect(() => load(policy, { ...input, facts: corrupt })).toThrow(/condition outcomes/)
  corrupt.afterAnswers.find((a) => a.at === step.site)!.at = step.yes
  expect(() => load(policy, { ...input, facts: corrupt })).toThrow(/first checkpoint/)
})
test('a necessary answer cannot also be declared a bypass', () => {
  const corrupt = structuredClone(facts)
  const cut = corrupt.skipCauses.find((c) => 'root' in c)!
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
  const other = structuredClone(facts)
  other.guidance.nodes.find((n) => n.changes.carry)!.changes.carry = false
  expect(() => verifyPlanner(other)).toThrow(/outcome/)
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

test('one AIR answer cannot inherit another occurrence’s route or ending', () => {
  const other = structuredClone(facts)
  const choice = (i: number) => other.guidance.nodes[i].choices[0]
  expect(other.plannerGraph.rows[35].site).toBe('seen240+356356')
  expect(other.plannerGraph.rows[73].site).toBe('seen240+356356')
  expect([choice(35).routes, choice(73).routes]).toEqual([['kano'], ['minagi']])
  choice(73).routes = choice(35).routes
  expect(() => verifyPlanner(other)).toThrow(/outcome/)
  expect([127, 129, 346].map((i) => choice(i).commitsTo)).toEqual([
    'seen241+415282',
    'seen241+354840',
    'seen241+415282',
  ])
})

test('matching a menu and 19 points cannot justify a fork, and equality fails each threshold', () => {
  const data = readInputs('.', 'Kanon')
  const other = structuredClone(data.facts) as Facts
  const { rows, scores } = other.plannerGraph
  const { nodes } = other.guidance
  expect([12051, 12471].map((i) => [rows[i].site, scores[i], nodes[i].changes.exits])).toEqual([
    ['seen180+183238', 19, true],
    ['seen180+183238', 19, false],
  ])
  nodes[12471].choices = nodes[12051].choices
  expect(() => verifyPlanner(other)).toThrow(/outcome/)
  const checks = other.conditions.flatMap((p) => p.steps).filter((s) => s.basis.kind === 'threshold')
  expect(checks.map((s) => s.basis)).toEqual([
    { kind: 'threshold', minimum: 15 },
    { kind: 'threshold', minimum: 19 },
  ])
  for (const { basis } of checks)
    if (basis.kind === 'threshold') {
      basis.minimum++
      expect(() => load({ game: 'Kanon', calendar: true }, { ...data, facts: other })).toThrow(/threshold/)
      basis.minimum--
    }
})

test('event publication rejects late requirements, exclusions, substituted arms and invented links', () => {
  const source = structuredClone(input.guide) as { events: Record<string, Record<string, unknown>> }
  const event = (id: string, override: Record<string, unknown>) => () =>
    load(policy, {
      ...input,
      guide: { ...source, events: { ...source.events, [id]: { ...source.events[id], ...override } } },
    })
  expect(event('straw-prank', { visit: 'seen230+145892' })).toThrow(/visit/)
  expect(event('dishwater', { exclude: null })).toThrow(/exclude/)
  const trigger = source.events.cupboard.trigger as { pass: boolean }
  expect(event('cupboard', { trigger: { ...trigger, pass: !trigger.pass } })).toThrow(/Unproved event/)
  expect(event('cupboard', { trigger: source.events.fridge.trigger })).toThrow(/Unproved event/)
  expect(event('cupboard', { scope: { kind: 'episode', entry: 'seen163' } })).toThrow(/Unproved event/)
  expect(event('undeclared', source.events['alley-rematch'])).toThrow(/Event inventory/)
})

test('all three storage answers survive both merges and only real DREAM prefixes enter AIR', () => {
  const { planner: p } = project(load(policy, input))
  const save = p.saves.find((s) => s.menu === 'seen190+102110')
  if (save?.kind !== 'events') throw Error('Missing storage save')
  const ids = ['event:seen163+280266:1', 'event:seen163+280296:1', 'event:seen163+280326:1']
  expect(save.comparisons).toEqual([508, 543].map((row) => ({ row, outcomes: ids.map((id) => [id]) })))
  for (const [j, id] of ids.entries()) {
    const goal = p.events.find((e) => e.id === id)!
    const mon = eventMonitor(p.graph, goal, p.handoff)
    expect(() => mon.start(3)).toThrow(/Unproved/)
    const states = mon.positions([mon.start(0)], save.menu).filter((s) => save.rows.includes(s.row))
    expect(states.map((s) => s.row).sort()).toEqual([508, 543])
    for (const state of states) {
      const prefix = mon.answer(state, j)
      const path = mon.plan(prefix)!
      expect(path.some(([site]) => site === 'seen163+315372')).toBe(false)
      expect(path.some(([site, k]) => site === 'seen163+245570' && k === 1)).toBe(false)
      expect(mon.plan(mon.answer(state, (j + 1) % 3))).toBeUndefined()
    }
  }
})

test('a graph edit cannot redirect a verified DREAM handoff into SUMMER', () => {
  const graph = structuredClone(input.graph) as { entries: { carry?: unknown; scene: string }[] }
  graph.entries.find((e) => e.carry)!.scene = 'seen700'
  expect(() => load(policy, { ...input, graph })).toThrow(/chapter link/)
})
