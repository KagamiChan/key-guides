import { describe, expect, test } from 'vitest'
import { layout } from '@key-guides/layout'
import { plan, replay } from '@key-guides/planner'
import { readFileSync } from 'node:fs'
import { LANGS } from '@key-guides/web-kit/i18n'
import { publication as source } from '../generate'
const { prepareUi, translate } = await import('../src/i18n')
await Promise.all(LANGS.map(prepareUi))

// Compile before Vite resolves the generated assets, including on a fresh root test run.
const {
  achievements,
  applyEdit,
  chapterOf,
  chapters,
  goals,
  initial,
  planning,
  manifest,
  savePoints,
  skipCauses,
  warningText,
  warnings,
} = await import('../src/catalog')
const { buildNodes, sourceOf } = await import('../src/nodes')
const { createSearch, overviewMatch } = await import('../src/search')
const { publication, collectSections } = await import('../src/publication')
const { editorial } = await import('../src/editorial')
const data = await collectSections(manifest.sections.map((item) => item.id))
const { cards, diagram } = data
const { details } = source
const all = Object.values(cards)
const { planner, roots, routePlan, restore, goalOptions } = planning(await publication.planner())
const matches = createSearch(await publication.search())
const { exportMarkdown } = await import('../src/export-md')

const dream = chapters.find((c) => c.id === 'DREAM')!
const bird = chapters.find((c) => c.id === 'AIR')!
const en = translate('en')

test('the editorial bundle cites each dated release and separates game roles from adaptations', () => {
  const guide = editorial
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
  const { about, editions } = editorial
  const comparison = about.sections.find((s) => s.heading[1].includes('(ME)'))!
  const windows = editions.find((e) => e.summary[1].includes('(ME)'))!
  for (const [i, title] of ['初空之章', 'First Sky Chapter', '初空の章'].entries()) {
    for (const fact of ['RealLive', '1,047', '433', '614', '56,560']) expect(comparison.body[i]).toContain(fact)
    expect(comparison.body[i]).toContain(title)
    expect(windows.summary[i]).toContain(title)
    expect(windows.summary[i]).toMatch(/DREAM.*SUMMER.*AIR/)
    expect(readFileSync(new URL('../src/content/buy.' + LANGS[i] + '.mdx', import.meta.url), 'utf8')).toMatch(
      /53.*F352.*9032.*Steam/,
    )
  }
})

test('guide copy is complete in all locales and keeps implementation IDs out of the text', () => {
  const guide = editorial
  const triples = [
    ...[...guide.intro, ...guide.about.sections].flatMap((s) => [s.heading, s.body]),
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

test('each isolated section renders its own cards and cross-section references', async () => {
  expect(manifest.counts).toMatchObject({ cards: 496, menus: 123 })
  expect(skipCauses).toHaveLength(19)
  expect(Object.keys(cards).sort()).toEqual(Object.keys(source.cards).sort())
  for (const { id } of manifest.sections) {
    const slice = await publication.section(id)
    const nodes = buildNodes(slice.cards, en, initial)
    expect(Object.values(slice.cards).every((card) => card.section === id && nodes.has(card.id))).toBe(true)
    for (const card of Object.values(slice.cards)) {
      if ('next' in card) expect(nodes.get(card.next)?.kind).toBe(cards[card.next]!.semanticKind)
    }
    const md = exportMarkdown(en, slice, id)
    expect(md.match(/^### .+$/gm)).toHaveLength(1)
  }
})
test('marks every save menu and resolves upstream references without creating the excluded choice', () => {
  const nodes = buildNodes(cards, en, initial)
  const revealed = buildNodes(cards, en, { ...initial, spoilers: true })
  expect(savePoints).toHaveLength(15)
  expect(
    [...nodes.values()]
      .filter((n) => n.hasSavePoint)
      .map((n) => n.id)
      .sort(),
  ).toEqual(savePoints.map((point) => point.menu).sort())
  expect(skipCauses.filter((c) => !nodes.has(c.id)).map((c) => c.id)).toEqual(['seen233+31358'])
  const affected = all.filter((c) => c.semanticKind === 'condition' || c.id === 'seen203+72298')
  expect(affected).toHaveLength(18)
  for (const { id } of affected) {
    expect(nodes.get(id)!.skipCause).toBeUndefined()
    const cause = revealed.get(id)!.skipCause!
    expect(cause.id).toBe(id)
    expect(cause.refs.length).toBeGreaterThan(0)
    for (const { menu, pick, label } of cause.refs) {
      const target = nodes.get(pick === undefined ? menu : `${menu}/${pick}`)!
      expect(target.title).toContain(label[1])
    }
  }
})

test('links story achievements to goals and keeps manual checks independent of existing progress', () => {
  expect(achievements.map((a) => a.id)).toEqual(
    Array.from({ length: 15 }, (_, i) => 'ACHIEVEMENT_' + String(i).padStart(3, '0')),
  )
  const story = achievements.filter((a) => a.exitId)
  expect(story).toHaveLength(12)
  for (const { exitId, marker, id } of story) {
    const card = cards[exitId!]!
    expect(card).toMatchObject({ semanticKind: 'ending', marker, achievement: id })
    expect(goalOptions(chapterOf(card))).toContainEqual(card)
  }
  const legacy = { ...initial, completed: [story[0]!.exitId], achievements: undefined }
  expect(restore(JSON.stringify(legacy)).achievements).toEqual([])
  const checked = { ...legacy, achievements: [story[1]!.id] }
  expect(restore(JSON.stringify(checked))).toMatchObject({
    completed: legacy.completed,
    achievements: checked.achievements,
  })
  expect(() => restore(JSON.stringify({ ...legacy, achievements: legacy.completed }))).toThrow()
})

test('publishes the full, disjoint AIR catalog and all goals', () => {
  expect(
    chapters.map((ch) => all.filter((c) => chapterOf(c) === ch && c.semanticKind === 'choice-menu').length),
  ).toEqual([106, 0, 17, 0])
  expect(goals.filter((g) => g.semanticKind === 'ending')).toHaveLength(15)
  expect(goals.filter((g) => g.semanticKind === 'event')).toHaveLength(43)
  expect(new Set(chapters.flatMap(goalOptions))).toEqual(new Set(goals))
  expect(cards['seen233+31358']).toBeUndefined()
  for (const ch of chapters) {
    const visible = Object.fromEntries(all.filter((c) => chapterOf(c) === ch).map((c) => [c.id, c]))
    const { boxes, wires } = layout(visible, diagram, 'en', () => 65)
    expect(Object.keys(boxes).sort()).toEqual(ch.reading.flatMap((s) => s.cards).sort())
    for (const wire of wires) expect(boxes[wire.from]!.y).toBeLessThan(boxes[wire.to]!.y)
    expect(Object.values(boxes).every((b) => b.width === 224)).toBe(true)
  }
})

describe.each(['zh', 'en', 'ja'] as const)('%s reader', (locale) => {
  const t = translate(locale === 'zh' ? 'zh-CN' : locale)
  const safe = buildNodes(cards, t, initial)
  const revealed = buildNodes(cards, t, { ...initial, spoilers: true })
  test('exports the verified walkthrough in reading order without internal keys', () => {
    const md = exportMarkdown(t, data)
    expect(md).toBe(exportMarkdown(t, data))
    expect(md.startsWith(`# AIR · ${t.title}\n`)).toBe(true)
    expect(md).toContain(String(planner.build))
    expect(md).toContain(t.order)
    expect(md).toContain(t.saveNote)
    expect(md.match(/^## .+$/gm)).toEqual(['## DREAM', '## SUMMER', '## AIR', '## ' + t.sky])
    expect(md.match(/^### .+$/gm)).toEqual(chapters.flatMap((ch) => ch.reading.map((p) => '### ' + p.title[locale])))
    expect(md).not.toMatch(/seen\d+|(?:gate|event)\/|ACHIEVEMENT_|choice-(?:menu|option)|undefined|null/)
    const menus = chapters
      .flatMap((ch) => ch.reading.flatMap((part) => part.cards.map((id) => cards[id]!)))
      .filter((c) => c.semanticKind === 'choice-menu')
    expect(md.match(/^#### .+$/gm)).toEqual(menus.map((c) => `#### #${c.number} · ${c.date}  ${c.title[locale]}`))
    expect(md.match(/^\d+\. \*\*.+?\*\*/gm)).toEqual(
      menus.flatMap((menu) => menu.children.map((id, i) => `${i + 1}. **${cards[id]!.title[locale]}**`)),
    )
    for (const { id } of menus) {
      const prompt = t.text(details.anchors[id]!.prompt)
      if (prompt) expect(md).toContain(prompt)
      expect(md).toContain(revealed.get(id)!.note!.outcome)
    }
    for (const point of savePoints) expect(md).toContain(t.text(point.purpose))
    for (const goal of goals) expect(md).toContain(revealed.get(goal.id)!.title)
  })
  test('includes all five editorial pages and reveals localized menu outcomes only on request', () => {
    for (const field of [
      editorial.intro[0]!.body,
      editorial.timeline[0]!.title,
      editorial.staff[0]!.role,
      editorial.editions[0]!.summary,
      editorial.about.sections[0]!.body,
    ]) {
      expect(t.text(field).trim()).not.toBe('')
    }
    const enriched = Object.entries(details.notes).filter(([, note]) => note.outcome)
    expect(enriched).toHaveLength(100)
    for (const [id, note] of enriched) {
      expect(safe.get(id)!.note?.outcome).toBe(t.hide)
      expect(safe.get(id)!.note?.hint).toBeUndefined()
      expect(revealed.get(id)!.note).toMatchObject({
        outcome: t.text(note.outcome!),
        hint: id === 'seen230+145892' ? undefined : t.text(note.summary),
      })
    }
  })
  test('covers six kinds and every coordinate without revealing hidden goals', () => {
    expect(new Set([...safe.values()].map((n) => n.kind)).size).toBe(6)
    expect(safe.size).toBe(496)
    for (const c of all) {
      const node = safe.get(c.id)!
      expect(node.kind).toBe(c.semanticKind)
      expect(node.chapter).not.toMatch(/seen\d+|gate\//)
      if ('source' in c) expect(sourceOf(c).join(' ')).toContain(c.source.scene + '+' + c.source.offset)
      if (c.semanticKind === 'event') {
        expect(sourceOf(c)).toContain(c.guard)
        expect(JSON.stringify(revealed.get(c.id)?.note ?? {})).not.toMatch(/seen\d+|gate\//)
      }
      if (c.semanticKind === 'event' || c.semanticKind === 'ending') {
        expect(node.title).not.toBe(c.title[locale])
        expect(revealed.get(c.id)?.title).toBe(
          c.section === 'extra' && locale === 'en' ? 'End of First Sky' : c.title[locale],
        )
      }
      if (node.kind === 'condition') {
        expect(node.checks.join('')).toContain('#')
        expect(node.branches.every((b) => safe.has(b.id))).toBe(true)
      }
    }
  })
  test('distinguishes repeated answers by menu and position, with safe cues for each fork', () => {
    for (const numbers of [[13, 14], [45, 46], [64, 66], [73, 83], [81], [85, 86], [90, 91], [120, 121, 122, 123]]) {
      const menus = numbers.map((n) => safe.get(matches('#' + n)[0]!.id)!)
      expect(new Set(menus.map((menu) => menu.title)).size).toBe(numbers.length)
      for (const menu of menus) {
        expect(menu.note?.title).toBeTruthy()
        if (menu.kind !== 'choice-menu') throw Error(menu.id)
        for (const option of menu.options) {
          expect(matches(option.label).some((hit) => hit.id === option.id)).toBe(true)
        }
      }
    }
    expect(safe.get('seen233+84552')!.note?.title).toContain('#89')
    expect(safe.get('seen203+72298')!.note?.title).toContain('#28')
    expect(t.text(editorial.intro[4]!.body)).toContain('#87.2')
    expect(t.text(editorial.intro[5]!.body)).toMatch(/#98(?:\.1| 选第一项)/)
  })
  test('compares the same features as the current edition cards and identifies the shared audit', () => {
    const rows = editorial.comparisonRows!.slice(1)
    const [steam, jp] = editorial.editions.filter((e) => e.links?.some((link) => link.kind === 'store'))
    expect(rows.map((row) => t.text(row.steam))).toEqual(steam!.features.map(t.text))
    expect(rows.map((row) => t.text(row.switch))).toEqual(jp!.features.map(t.text))
    expect(rows.some((row) => t.text(row.switch).includes('2.0.1'))).toBe(true)
    const { verification, sections, errata } = editorial.about
    expect(verification.find((row) => row.label[1].includes('both games'))?.value).toEqual(['850', '850', '850'])
    expect(sections.some((section) => t.text(section.body).includes('850'))).toBe(true)
    expect(t.text(errata!.template!)).toContain(locale)
  })
  test('keeps identically worded answers distinct and searchable', () => {
    const node = safe.get('seen230+145892')!
    if (node.kind !== 'choice-menu') throw Error('Expected #81')
    expect(node.options.map((o) => o.index)).toEqual([0, 1, 2])
    expect(new Set(node.options.map((o) => o.label)).size).toBe(1)
    expect(matches('#81.2').map((s) => s.id)).toEqual([node.options[1]!.id])
    expect(matches(node.options[0]!.label).map((s) => s.id)).toEqual(
      expect.arrayContaining(node.options.map((o) => o.id)),
    )
  })
})

test('matches exact menu and answer IDs, full-width forms and every reviewed prompt', () => {
  for (const q of ['#7', '＃７']) expect(matches(q).map((h) => h.id)).toEqual(['seen170+28458'])
  expect(matches('＃７．１').map((h) => h.id)).toEqual(['seen170+28458/0'])
  expect(matches('#88')).toEqual([])
  expect(matches('Does this phone work')[0]).toMatchObject({ id: 'seen170+136824', excerpt: '❝Does this phone work?❞' })
  for (const [id, anchor] of Object.entries(details.anchors)) {
    for (const prompt of anchor.prompt) if (prompt) expect(matches(prompt)[0]).toMatchObject({ id, excerpt: prompt })
  }
})

test('searches all aliases, conditions, events and endings', () => {
  expect(matches('   ')).toEqual([])
  expect(overviewMatch(' SUMMER ')?.id).toBe('SUMMER')
  expect(overviewMatch('Sky')).toBeUndefined()
  for (const alias of ['Hatsuzora', 'First Sky', '初空']) {
    expect(overviewMatch(alias)?.id).toBe('First Sky')
    expect(matches(alias).map((s) => s.id)).toEqual(['seen800+115280'])
  }
  for (const c of all) expect(matches(c.title.en).some((row) => row.id === c.id)).toBe(true)
})

test('distinguishes a carried answer from a recorded visit', () => {
  const gate = 'gate/seen203+1384/0'
  for (const heard of [0, 1, 'unknown'] as const) {
    const nodes = buildNodes(cards, en, { ...initial, heard })
    expect(nodes.get(gate)?.badges).not.toContain('visited')
    const selected = [...nodes.values()].filter((n) => n.badges?.includes('selectedPath'))
    expect(selected.map((n) => n.id)).toEqual(heard === 'unknown' ? [] : [gate + (heard ? '/yes' : '/no')])
    if (heard !== 'unknown') expect(nodes.get(gate)?.title).toContain(heard ? '#44' : '#47')
  }
})

test('keeps prior facts and both possible AIR histories distinct', () => {
  const run = replay(planner, roots(bird, 'unknown'), [])
  expect(plan(planner, run, 'alley').map((path) => Boolean(path.result))).toEqual([false, true])
  const kitchen = plan(planner, run, 'kitchen')
  expect(kitchen.every((path) => path.result?.prior?.requires.some(([site]) => site === 'seen230+93886'))).toBe(true)
  const path = plan(planner, replay(planner, roots(dream, 'unknown'), []), 'kitchen')[0]!
  expect(path.result?.handoff?.after).toBeGreaterThan(0)
  expect(
    plan(planner, run, 'seen420+355798').map((p) => [p.result?.witness.length, p.result?.required.length]),
  ).toEqual([
    [11, 3],
    [12, 3],
  ])
})

test('round trips a failed run and recovers without changing confirmed facts', () => {
  const saved = {
    ...initial,
    heard: 1,
    goals: { AIR: 'seen420+355798' },
    completed: ['event/kitchen'],
    visits: { AIR: [['seen163+9072', 1]] },
  }
  const p = restore(JSON.stringify(saved))
  const run = replay(planner, roots(bird, p.heard), p.visits.AIR!)
  const repair = plan(planner, run, p.goals.AIR!)[0]!
  expect(repair.keep).toBe(0)
  expect(repair.result?.witness[0]).toEqual(['seen163+9072', 0])
  expect(p.visits.AIR).toEqual(saved.visits.AIR)
  expect(p.completed).toEqual(saved.completed)
  expect(() => restore(JSON.stringify({ ...saved, build: 1 }))).toThrow()
  expect(() => restore(JSON.stringify({ ...saved, visits: { DREAM: saved.visits.AIR } }))).toThrow()
})

test('merges independent edits and rejects stale chapter rewrites', () => {
  const saved = restore(
    JSON.stringify({
      ...initial,
      visits: { AIR: [['seen163+9072', 0]] },
      achievements: [achievements[1]!.id],
      goals: { AIR: 'event/alley' },
    }),
  )
  expect(applyEdit(saved, initial, { spoilers: true })).toEqual({ ...saved, spoilers: true })
  const checked = applyEdit(saved, initial, { list: 'achievements', id: achievements[2]!.id, checked: true })!
  expect(checked.achievements).toEqual(achievements.slice(1, 3).map((a) => a.id))
  expect(applyEdit(saved, initial, { chapter: 'AIR', log: [] })).toBeUndefined()
  expect(applyEdit(saved, saved, { chapter: 'AIR', log: [] })?.visits.AIR).toEqual([])
  expect(applyEdit(saved, initial, { chapter: 'DREAM', log: [['seen170+28458', 0]] })?.visits.AIR).toEqual(
    saved.visits.AIR,
  )
})

test('projects only a chosen plan and stops at eventDoneAt', () => {
  expect(routePlan(bird, initial).paths).toEqual([])
  const departure = { ...initial, goals: { AIR: 'seen420+355798' } }
  const path = routePlan(bird, departure)
  expect(path.either).toBe(true)
  const chart = buildNodes(cards, en, departure, path)
  expect(chart.get('seen163+9072/0')?.badges).toContain('required')
  expect(chart.get('seen203+130550/1')?.badges).toContain('trap')
  expect(path.recommendation).toEqual(['seen163+9072', 0])
  expect(chart.get('seen163+9072/1')?.badges).toContain('trap')
  const progress = { ...initial, goals: { AIR: 'event/alley' } }
  const alley = routePlan(bird, progress)
  expect(alley.either).toBe(false)
  expect(alley.preview).toBe(true)
  expect(alley.needsStory).toBe(true)
  expect(alley.recommendation).toBeUndefined()
  expect(buildNodes(cards, en, progress, alley).get('seen163+9072/0')!.badges).toEqual([])
  expect(routePlan(bird, { ...progress, heard: 0 })).toMatchObject({ needsStory: true, preview: false, picks: [] })
  expect(routePlan(bird, { ...progress, heard: 1 })).toMatchObject({
    needsStory: false,
    preview: false,
    recommendation: ['seen163+9072', 0],
  })
  expect(alley.live?.eventDoneAt).toBe(7)
  expect(alley.picks).toHaveLength(7)
  const done = routePlan(bird, { ...progress, visits: { AIR: alley.picks } })
  expect(done.live?.eventDoneAt).toBe(0)
  expect(done.live?.witness).toHaveLength(3)
  expect(done.picks).toEqual([])
  expect(buildNodes(cards, en, progress, done).get('seen203+130550/1')?.badges).toEqual([])
})

test('matches menu dates across languages and links Steam titles to concealed exits', () => {
  for (const date of ['July 19', '07-19', '7月19日']) {
    const hits = matches(date)
    expect(hits.length).toBeGreaterThan(0)
    for (const hit of hits) expect(cards[hit.id]).toMatchObject({ semanticKind: 'choice-menu', date: '07-19' })
  }
  for (const a of achievements.filter((a) => a.exitId)) {
    for (const title of a.title) expect(matches(title).map((row) => row.id)).toContain(a.exitId)
  }
})

test('distinguishes route loss from context-dependent risk', () => {
  const labels = Object.values(warnings)
    .flat()
    .map((w) => warningText(en, w))
  expect(labels.some((s) => s.includes(en.lose))).toBe(true)
  expect(labels.some((s) => s.includes(en.riskOf))).toBe(true)
})
