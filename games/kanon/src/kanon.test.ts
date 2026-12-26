import { expect, test } from 'vitest'
import { EditorialBundleSchema, successors } from '@key-guides/model'
import { opportunities, plan, replay } from '@key-guides/planner'
import { contracts } from '../../../packages/compiler/test/contract.ts'
import {
  buyingNotes,
  kanonRoots,
  loadAchievements,
  loadEditorial,
  loadKanon,
  loadSavePoints,
  loadSkipCauses,
  secondAnswers,
} from './index.ts'

const bundle = loadKanon()
const { planner, cards } = bundle
const skips = loadSkipCauses()
const saves = loadSavePoints()
const achievements = loadAchievements()
const editorial = loadEditorial()
contracts(bundle)

test('the Kanon editorial bundle covers the cited chronology, credits and edition comparisons', () => {
  const { timeline, staffGroups, editions, comparisonRows, about } = EditorialBundleSchema.parse(editorial)
  expect(timeline).toHaveLength(18)
  expect(timeline.every((item) => item.source && item.date.length === 10)).toBe(true)
  // Only the PS2 and PSP ports lack a confirmed edition-specific reference.
  expect(timeline.filter((item) => item.source?.url === 'https://vndb.org/v33').map((item) => item.date)).toEqual([
    '2002-02-28',
    '2007-02-15',
  ])
  expect(timeline.find((item) => item.date === '2000-09-14')?.source?.url).toBe('https://vndb.org/r270')
  expect(timeline.find((item) => item.date === '2024-12-05')?.source?.url).toBe('https://vndb.org/r123866')
  expect(timeline.find((item) => item.tag === 'steam')?.date).toBe('2024-06-19')
  expect(staffGroups?.map((group) => [group.id, group.rows.length])).toEqual([
    ['core', 7],
    ['cast', 12],
    ['songs', 2],
    ['adaptations', 2],
    ['ports', 3],
    ['localization', 3],
  ])
  expect(staffGroups?.every((group) => group.sources?.length)).toBe(true)
  const [steam, switchEdition] = editions.filter((edition) => edition.links?.some((link) => link.kind === 'store'))
  expect(steam?.features).toEqual(comparisonRows?.map((row) => row.steam))
  expect(switchEdition?.features).toEqual(comparisonRows?.map((row) => row.switch))
  for (const edition of [steam, switchEdition]) {
    for (const link of edition!.links!.filter((link) => link.kind === 'store')) {
      const date = timeline.find((item) => item.source?.url === link.url)!.date
      expect(edition!.summary.every((text) => text.includes(date))).toBe(true)
      expect(link.label.join(' ')).not.toMatch(/\d{4}-\d{2}-\d{2}/)
    }
  }
  expect(switchEdition?.features[0]?.every((text) => text.includes('2.0.0'))).toBe(true)
  expect(about.verification.map((row) => row.value[1])).toEqual([
    '2850310',
    String(planner.build),
    '163',
    '330',
    '11',
    '614',
    '1,037',
    '41',
    '850',
  ])
})

test('the ME fireworks exception is visible in every locale without adding a Steam prerequisite', () => {
  const comparison = editorial.about.sections.find((s) => s.heading[1].includes('(ME)'))!
  const windows = editorial.editions.find((e) => e.summary[1].includes('(ME)'))!
  const advice = buyingNotes.questions.find((q) => q.body[1].includes('ADD'))!
  const event = bundle.details.events.events['quiet-prank-week']!
  const fireworks = 'seen130+213916'
  expect(planner.events['quiet-prank-week']!.steps.map(([menu]) => menu)).not.toContain(fireworks)
  for (const [i, second] of ['第二项', 'second', '2番目'].entries()) {
    for (const fact of ['RealLive', '1,047', '433', '614', '56,560']) expect(comparison.body[i]).toContain(fact)
    for (const copy of [windows.summary, advice.body, event.hint, bundle.details.notes[fireworks]!.summary]) {
      expect(copy[i]).toContain('Steam')
      expect(copy[i]).toContain('ME')
      expect(copy[i]).toContain(second)
    }
  }
})

function checkText(value: unknown) {
  expect(value).toEqual([expect.stringMatching(/\S/), expect.stringMatching(/\S/), expect.stringMatching(/\S/)])
  for (const line of value as string[]) {
    expect(line).not.toMatch(/seen\d{3}|gate\/|\b(?:600[245]|1200[12]|2400[67])\b/i)
  }
}

test('guidebook copy and menu commentary are localized and free of script identifiers', () => {
  expect(Object.values(bundle.details.notes)).toHaveLength(163)
  for (const note of Object.values(bundle.details.notes)) {
    for (const text of [note.title, note.summary, note.outcome, ...note.options]) checkText(text)
  }
  for (const entry of skips) {
    checkText(entry.symptom)
    checkText(entry.cause)
    for (const ref of entry.refs) checkText(ref.label)
  }
  for (const save of saves) {
    for (const text of [save.title, save.purpose, save.date]) checkText(text)
    for (const branch of save.branches) {
      checkText(branch.label)
      checkText(branch.leadsTo)
    }
  }
  for (const item of achievements) {
    for (const text of [item.title, item.description, item.unlockHint]) checkText(text)
  }
  const { intro, timeline, staff, editions, about } = editorial
  for (const { heading, body } of [...intro, ...about.sections, ...buyingNotes.questions]) {
    checkText(heading)
    checkText(body)
  }
  const dates = timeline.map((entry) => entry.date)
  expect(dates).toEqual(dates.toSorted())
  for (const item of [...timeline, ...editions]) {
    checkText(item.title)
    checkText(item.summary)
  }
  for (const { features } of editions) features.forEach(checkText)
  for (const { name, role } of staff) {
    checkText(name)
    checkText(role)
  }
  for (const { label, value } of about.verification) {
    checkText(label)
    checkText(value)
  }
})

test('skip advice covers every gate and links upstream to the correct menu or answer', () => {
  const ids = new Set(skips.map((entry) => entry.id))
  expect(ids.size).toBe(skips.length)
  for (const card of Object.values(cards)) {
    if (
      card.semanticKind === 'condition' ||
      (card.semanticKind === 'choice-menu' && [81, 85, 97, 118, 140, 159, 160, 162].includes(card.number))
    ) {
      expect(ids.has(card.id)).toBe(true)
    }
  }
  for (const { id, refs } of skips) {
    expect(['choice-menu', 'condition']).toContain(cards[id]?.semanticKind)
    expect(refs.length).toBeGreaterThan(0)
    for (const { menu, pick, label } of refs) {
      const node = planner.nodes[menu]!
      if (!('options' in node)) throw new Error(menu)
      const targets = new Set(pick === undefined ? node.options : [node.options[pick]!])
      const expected =
        pick === undefined ? bundle.details.notes[menu]!.title : bundle.details.anchors[menu]!.options[pick]
      expect(label).toEqual(expected)
      for (const target of targets) {
        for (const next of successors(planner.nodes[target]!)) targets.add(next)
      }
      expect(targets.has(id), menu + ' → ' + id).toBe(true)
    }
  }
})

test('the advertised save forks replay to all available exits at the audited answer counts', () => {
  const forks = new Map(saves.map((save) => [save.menu, save]))
  expect(forks.size).toBe(10)
  expect(new Set(saves.map((save) => save.id)).size).toBe(saves.length)
  for (const save of saves) {
    const anchor = bundle.details.anchors[save.menu]!
    const day = Number(anchor.date.slice(3))
    expect(save.date).toEqual(['1月' + day + '日', 'January ' + day, '1月' + day + '日'])
    expect(save.chapter).toBe(planner.nodes[save.menu]!.section)
    expect(save.branches.map(({ label, pick }) => ({ label, pick }))).toEqual(
      anchor.options.map((label, pick) => ({ label, pick })),
    )
  }
  const reached = new Set<string>()
  for (const [history, root] of kanonRoots('unknown').entries()) {
    const markers: number[] = []
    let answers = 0
    function visit(index: number, path: keyof typeof secondAnswers) {
      const { site, children } = planner.rows[index]!
      const card = cards[site]!
      if (card.semanticKind === 'ending') {
        markers.push(card.marker!)
        return
      }
      if (card.semanticKind !== 'choice-menu') throw new Error(site)
      const fork = forks.get(site)
      if (fork) reached.add(site)
      const picks = fork ? fork.branches.map((b) => b.pick) : [Number(secondAnswers[path].includes(card.number))]
      for (const pick of picks) {
        answers++
        visit(children[pick]!, card.number === 31 ? (pick === 0 ? 'school' : 'home') : path)
      }
    }
    visit(planner.roots[root]!, 'start')
    expect(answers).toBe([174, 175, 176, 177][history])
    expect(markers.sort((a, b) => a - b)).toEqual(
      history < 2 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    )
  }
  expect(reached).toEqual(new Set(forks.keys()))
})

test('only the eleven hidden Steam achievements map to story markers and exact exits', () => {
  expect(achievements).toHaveLength(bundle.policy.achievementSchema.count)
  for (const [index, item] of achievements.entries()) {
    expect(item.apiKey).toBe('ACHIEVEMENT_' + String(index).padStart(3, '0'))
    expect(item.id).toBe(item.apiKey)
    expect(item.hidden).toBe(index >= 1 && index <= 11)
    if (item.hidden) {
      expect(item.marker).toBe(index)
      expect(cards[item.exitId]).toMatchObject({ semanticKind: 'ending', marker: index })
    } else {
      expect(item.marker).toBeUndefined()
      expect(item.exitId).toBeUndefined()
    }
  }
})

test('calendar links span January 7–30 even after the common chapter splits', () => {
  expect(bundle.dates).toHaveLength(24)
  expect(bundle.dates.every((day) => day.menus.length > 0)).toBe(true)
  expect(bundle.dates.at(-1)!.date).toBe('01-30')
})

test('keeps clear flags independent at #85 and #118 and gates Sayuri on Mai', () => {
  expect(planner.rows).toHaveLength(15516)
  expect(kanonRoots({ nayuki: 'unknown', mai: true })).toEqual(['seen050/2', 'seen050/3'])
  const all = replay(planner, kanonRoots('unknown'), [])
  expect(plan(planner, all, 'seen248+235764').map((x) => x.result !== null)).toEqual([false, false, true, true])
  for (const [site, mask, number] of [
    ['seen166+86984', 1, 85],
    ['seen248+107036', 2, 118],
  ] as const) {
    expect(cards[site]).toMatchObject({ number })
    for (const [bits, context] of all.contexts.entries()) {
      const seen = new Set([context.state])
      for (const i of seen) for (const child of planner.rows[i]!.children) seen.add(child)
      expect([...seen].some((i) => planner.rows[i]!.site === site)).toBe(!!(bits & mask))
    }
  }
})

test('all 6005 gains apply at the next decision and fresh starts reset the total', () => {
  expect(planner.scoreRegister).toBe(6005)
  for (const root of Object.values(planner.roots)) expect(planner.rows[root]!.score).toBe(0)
  const gains = new Set<string>()
  for (const row of planner.rows) {
    const node = planner.nodes[row.site]!
    if (!('options' in node)) continue
    if (node.score) gains.add(row.site)
    for (const [i, child] of row.children.entries()) {
      if (planner.rows[child]!.score !== row.score + (node.score?.[i] ?? 0)) throw new Error(row.site)
    }
  }
  expect(gains.size).toBe(17)
  expect(planner.nodes['seen050+121510']).toMatchObject({ score: [0, 1] })
})

test('route risk differs from a loss shared by every context', () => {
  const warnings = opportunities(planner)
  expect(warnings['seen050+121510']![0]).toEqual({ risk: ['ayu'], lose: [] })
  expect(warnings['seen110+119078']![1]).toEqual({ risk: [], lose: ['ayu'] })
})
