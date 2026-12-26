import { expect, test } from 'vitest'
import { compile, readCatalog } from '@key-guides/compiler'
import { evaluate, plan, replay, savePoints } from '@key-guides/planner'
import { contracts } from '../../../packages/compiler/test/contract.ts'
import { EditorialBundleSchema } from '@key-guides/model'
import {
  air,
  airRoots,
  buyingGuide,
  loadAchievements,
  loadAir,
  loadEditorial,
  loadSavePoints,
  loadSkipCauses,
  type Triple,
} from './index.ts'

const bundle = loadAir()
const { planner, cards } = bundle
contracts(bundle)

const skipCauses = loadSkipCauses()
const saves = loadSavePoints()
const achievements = loadAchievements()

function checkReference(menu: string, pick: number | undefined, label: Triple) {
  const card = cards[menu]
  if (card?.semanticKind !== 'choice-menu') throw new Error('Missing menu ' + menu)
  if (pick === undefined) return
  expect(cards[card.children[pick]!]).toMatchObject({
    semanticKind: 'choice-option',
    owner: menu,
    source: { index: pick },
    title: { zh: label[0], en: label[1], ja: label[2] },
  })
  expect(planner.rows.some((row) => row.site === menu && row.children[pick] !== undefined)).toBe(true)
}

test('covers every gate, the alley and the excluded static menu with troubleshooting', () => {
  const excluded = 'seen233+31358'
  const gates = Object.values(cards).filter((c) => c.semanticKind === 'condition')
  expect(skipCauses.map((c) => c.id).sort()).toEqual([...gates.map((c) => c.id), 'seen203+72298', excluded].sort())
  for (const { id, refs } of skipCauses) {
    if (id === excluded) expect(refs).toEqual([])
    else expect(refs.length).toBeGreaterThan(0)
    for (const { menu, pick, label } of refs) checkReference(menu, pick, label)
  }
})

test('save points preserve the chapter, calendar and ordered options of reachable menus', () => {
  expect(new Set(saves.map((s) => s.id)).size).toBe(saves.length)
  for (const save of saves) {
    const { date, options } = bundle.details.anchors[save.menu]!
    const [month, day] = date.split('-').map(Number)
    const local = month + '月' + day + '日'
    expect(save.date).toEqual([local, (month === 7 ? 'July ' : 'August ') + day, local])
    expect(save.chapter).toBe(cards[save.menu]!.section === 'air' ? 'AIR' : 'DREAM')
    expect(save.branches.map((b) => b.pick)).toEqual(options.map((_, i) => i))
    for (const { pick, label } of save.branches) checkReference(save.menu, pick, label)
  }
})

test('the advertised endings coexist at a single state of each route fork', () => {
  // Each inner list describes the target markers for one ordered answer.
  const forks: Record<string, number[][]> = {
    bridge: [
      [2, 3, 4],
      [5, 6, 7, 8, 9],
    ],
    doll: [
      [8, 9],
      [5, 6, 7],
    ],
    'hide-and-seek': [[1], [2, 3, 4]],
    dinner: [[2, 4], [3]],
    misuzu: [[4], [2]],
    kano: [[6, 7], [5]],
    shrine: [[6], [7]],
    minagi: [[8], [9]],
  }
  function markers(start: number) {
    const states = new Set([start])
    const results = new Set<number>()
    for (const state of states) {
      const row = planner.rows[state]!
      const card = cards[row.site]!
      if (card.semanticKind === 'ending' && card.marker) results.add(card.marker)
      for (const child of row.children) states.add(child)
    }
    return results
  }
  for (const [id, targets] of Object.entries(forks)) {
    const { menu } = saves.find((save) => save.id === id)!
    expect(
      planner.rows.some(
        (row) =>
          row.site === menu &&
          targets.every((group, pick) => {
            const available = markers(row.children[pick]!)
            return group.every((marker) => available.has(marker))
          }),
      ),
      id,
    ).toBe(true)
  }
})

test('only the twelve hidden story achievements have matching compiled exits', () => {
  expect(achievements).toHaveLength(air.achievementSchema.count)
  achievements.forEach((award, i) => {
    const apiKey = 'ACHIEVEMENT_' + String(i).padStart(3, '0')
    expect(award).toMatchObject({ id: apiKey, apiKey, hidden: i >= 1 && i <= 12 })
    if (award.hidden) {
      expect(award.marker).toBe(i)
      expect(cards[award.exitId]).toMatchObject({ semanticKind: 'ending', marker: i, achievement: apiKey })
    } else {
      expect(award.marker).toBeUndefined()
      expect(award.exitId).toBeUndefined()
    }
  })
})

test('the editorial bundle cites each dated release and separates game roles from adaptations', () => {
  const guide = EditorialBundleSchema.parse(loadEditorial())
  const dates = guide.timeline.map((entry) => entry.date)
  expect(dates).toHaveLength(19)
  expect(dates).toEqual([...new Set(dates)].sort())
  expect(guide.timeline.every((entry) => entry.source && entry.date.length === 10)).toBe(true)
  expect(guide.timeline.filter((entry) => ['pc', 'console', 'steam'].includes(entry.tag))).toHaveLength(11)
  expect(guide.timeline.find((entry) => entry.date === '2025-07-14')?.tag).toBe('console')
  const groups = Object.fromEntries(guide.staffGroups!.map((group) => [group.id, group.rows]))
  expect(groups.cast).toHaveLength(12)
  expect(groups.songs).toHaveLength(3)
  expect(groups.adaptations).toHaveLength(2)
  expect(groups.cast?.find((row) => row.role[2] === '神奈備命')?.name[2]).toBe('西村ちなみ')
})

test('the ME comparison excludes First Sky and explains chapter access and the cake check', () => {
  const { about, editions } = loadEditorial()
  const comparison = about.sections.find((s) => s.heading[1].includes('(ME)'))!
  const windows = editions.find((e) => e.summary[1].includes('(ME)'))!
  const advice = buyingGuide.questions.find((q) => q.body[1].includes('F352'))!
  for (const [i, title] of ['初空之章', 'First Sky Chapter', '初空の章'].entries()) {
    for (const fact of ['RealLive', '1,047', '433', '614', '56,560']) expect(comparison.body[i]).toContain(fact)
    expect(comparison.body[i]).toContain(title)
    expect(windows.summary[i]).toContain(title)
    expect(windows.summary[i]).toMatch(/DREAM.*SUMMER.*AIR/)
    expect(advice.body[i]).toMatch(/53.*F352.*9032.*Steam/)
  }
})

test('guide copy is complete in all locales and keeps implementation IDs out of the text', () => {
  const guide = loadEditorial()
  const notes = Object.values(bundle.details.notes)
  expect(notes.filter((note) => note.outcome).length).toBeGreaterThanOrEqual(60)
  const triples = [
    ...notes.flatMap((n) => [n.title, n.summary, ...n.options, ...(n.outcome ? [n.outcome] : [])]),
    ...skipCauses.flatMap((c) => [c.symptom, c.cause, ...c.refs.map((r) => r.label)]),
    ...saves.flatMap((s) => [s.date, s.title, s.purpose, ...s.branches.flatMap((b) => [b.label, b.leadsTo])]),
    ...achievements.flatMap((a) => [a.title, a.description, a.unlockHint]),
    ...[...guide.intro, ...guide.about.sections, ...buyingGuide.questions].flatMap((s) => [s.heading, s.body]),
    ...guide.about.verification.flatMap((v) => [v.label, v.value]),
    ...guide.timeline.flatMap((t) => [t.title, t.summary]),
    ...guide.staff.flatMap((s) => [s.name, s.role]),
    ...guide.editions.flatMap((e) => [e.title, e.summary, ...e.features]),
  ]
  for (const triple of triples) {
    expect(triple).toHaveLength(3)
    for (const text of triple) {
      expect(text).toMatch(/\S/)
      expect(text).not.toMatch(/seen\d{3}|(?:register|reg|寄存器|レジスタ)\s*\d+|\b(?:120\d\d|6001)\b/i)
    }
    expect(triple[0] + triple[1]).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u)
  }
})

test('excludes the unreachable menu and preserves coincident labels at #81', () => {
  expect(planner.rows).toHaveLength(564)
  expect(cards['seen233+31358']).toBeUndefined()
  const menu = cards['seen230+145892']!
  if (menu.semanticKind !== 'choice-menu') throw new Error('Missing menu')
  expect(menu.number).toBe(81)
  const answers = menu.children.map((id) => cards[id]!)
  expect(new Set(answers.map((a) => a.title.en)).size).toBe(1)
  expect(answers.map((a) => a.semanticKind === 'choice-option' && a.source.index)).toEqual([0, 1, 2])
})

test('July 19 listening enables the July 20 detour without crossing an exit', () => {
  const path = plan(planner, replay(planner, 'seen170/0', []), 'seen241+415282')[0]!.result!
  const run = replay(planner, 'seen170/0', path.witness)
  const end = planner.rows[run.contexts[0]!.state]!
  expect(end.children).toEqual([])
  const heard = new Map(path.witness).get('seen190+183028') === 0
  expect(end.carry).toBe('seen163/' + Number(heard))
  const alley = plan(planner, replay(planner, airRoots('unknown'), []), 'alley')
  expect(alley.map((a) => a.result !== null)).toEqual([false, true])
  const witness = alley[1]!.result!.witness
  const step = witness.findIndex(([site]) => site === 'seen203+1384')
  expect(step).toBeGreaterThan(0)
  const after = replay(planner, airRoots('unknown'), witness.slice(0, step + 1))
  expect(after.contexts.map((ctx) => planner.rows[ctx.state]!.site)).toEqual(['seen203+130550', 'seen203+72298'])
  const kitchen = plan(planner, replay(planner, airRoots(1), []), 'kitchen')[0]!.result!
  expect(kitchen.prior?.requires).toContainEqual(['seen230+93886', 0])
})

test('distinguishes skipped, unknown and forced predicate results', () => {
  const facts = { history: 'unknown', score: 0, clearBits: {}, picks: new Map() } as const
  expect(evaluate(['picked', 'a', 0], facts)).toBe(false)
  expect(evaluate(['carried', 'a', 0], facts)).toBe('unknown')
  facts.picks.set('a', 'unknown')
  expect(evaluate(['not', ['picked', 'a', 0]], facts)).toBe('unknown')
  expect(evaluate(['and', ['picked', 'a', 0], ['visited', 'b']], facts)).toBe(false)
  expect(evaluate(['or', ['picked', 'a', 0], ['score', 0]], facts)).toBe(true)
})

test('the listening bit alone cannot decide mutually exclusive kitchen events', () => {
  const events = readCatalog(air)['event-goals']['seen163/1']!
  const run = replay(planner, airRoots('unknown'), [])
  for (const [goal, other] of [
    ['kitchen', 'dishwater'],
    ['dishwater', 'kitchen'],
  ] as const) {
    const prior = events[goal]!.dreamWitness!
    const plans = plan(planner, run, goal, prior)
    expect(plans[0]!.result).toBeNull()
    expect(plans[1]!.result?.witness.length).toBe(events[goal]!.witness.length)
    expect(plan(planner, run, other, prior).every((p) => p.result === null)).toBe(true)
  }
})

test('the last viable rollback can precede the final fork by several answers', () => {
  const root = 'seen170/0',
    goal = 'seen607+261632'
  const witness = readCatalog(air).goals[root]![goal]!.witness
  const keep = witness.findIndex(([site]) => site === 'seen220+239686')
  expect(keep).toBeGreaterThan(0)
  const failed = witness.slice(0, keep)
  failed.push(['seen220+239686', 0])
  for (let i = 0; i < 3; i++) {
    const state = replay(planner, root, failed).contexts[0]!.state
    failed.push([planner.rows[state]!.site, 0])
  }
  const fix = plan(planner, replay(planner, root, failed), goal)[0]!
  expect(fix.keep).toBe(keep)
  expect(fix.result!.witness[0]).toEqual(['seen220+239686', 1])
})

test('recovers the latest viable prefix and recommends only coexisting alternatives', () => {
  const root = 'seen163/0'
  const failure = 'seen163+10550',
    goal = 'seen420+355798'
  expect(savePoints(planner, replay(planner, root, []), goal, failure)).toEqual([
    { site: 'seen163+9072', first: 0, second: 1 },
  ])
  const lost = replay(planner, root, [['seen163+9072', 1]])
  expect(savePoints(planner, lost, goal, failure)).toEqual([])
  expect(plan(planner, lost, goal)[0]!.keep).toBe(0)
  expect(
    replay(planner, root, [
      ['seen163+9072', 1],
      ['seen163+68600', 0],
    ]).conflict,
  ).toBe(1)
})

test('rejects inverted and unwitnessed gates against the reduction', () => {
  const c = readCatalog(air)
  const gate = c.graph.nodes['gate/seen170+96962/2']!
  if (!('test' in gate)) throw new Error('Missing gate')
  const original = gate.test
  gate.test = ['not', gate.test]
  expect(() => compile(air, c)).toThrow(/Wrong condition/)
  gate.test = original
  // A redundant gate with identical destinations passes a destination-only check.
  const id = 'gate/redundant'
  c.graph.nodes[id] = {
    section: gate.section,
    test: ['and', original, ['not', original]],
    yes: gate.yes,
    no: gate.yes,
  }
  gate.yes = id
  c.conditions[id] = ['test', 'test', 'test']
  c.verification.gateWitnessIndexes[id + ':True'] = 0
  c.verification.gateWitnessIndexes[id + ':False'] = 1
  expect(() => compile(air, c)).toThrow(/Unsupported condition arm/)
}, 20000)
