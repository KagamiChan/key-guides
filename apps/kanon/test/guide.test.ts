import { expect, test } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadData } from '../generate'
import { layout } from '@key-guides/layout'
import { opportunities } from '@key-guides/planner'
import { dayOf, indexGuide, resolveAlias } from '../src/catalog'
import { exportMarkdown } from '../src/export-md'
import { edgeState, sliceDiagram } from '../src/chart'
import { analyze, fresh, mergeProgress, restore, retryHints, retrySources } from '../src/progress'
import { buildNodes, scoreBadge } from '../src/nodes'
import { search } from '../src/search'
import { readSlot, storyDay } from '../src/slots'
import { articles, pageRoute } from '../src/pages'
import { dateLabel, languages, positions, routes } from '../src/words'

const guide = indexGuide(loadData())
const p = fresh(guide)
const start = analyze(guide, p)
const general = opportunities(guide.planner)
const nodes = buildNodes(guide, 'en', p, start, general)

test.each(languages)('exports the complete verified walkthrough in %s without internal keys', (locale) => {
  const i = positions[locale]
  const md = exportMarkdown(guide, locale)
  expect(md).toBe(exportMarkdown(guide, locale))
  expect(md).toMatch(/^# Kanon · /)
  expect(md).toContain(String(guide.planner.build))
  expect(md).not.toMatch(/seen\d{3}|gate\/|event\/|save-\d|ACHIEVEMENT_|\bjan\d+\b|undefined|null|\[object Object\]/)
  expect(md.match(/^### #\d+ /gm)).toHaveLength(163)
  expect(md.match(/^\d+\. \*\*/gm)).toHaveLength(330)
  expect(md.match(/^> /gm)).toHaveLength(120)
  let previous = 0
  for (const { date, menus } of guide.dates) {
    const heading = md.indexOf('## ' + dateLabel(Number(date.slice(3)), locale) + '\n')
    expect(heading).toBeGreaterThan(previous)
    previous = heading
    for (const id of menus) {
      const menu = guide.cards[id]!
      if (menu.semanticKind !== 'choice-menu') throw Error(id)
      const start = md.indexOf(`### #${menu.number} ${menu.title[locale]}`)
      expect(start).toBeGreaterThan(previous)
      previous = start
      const block = md.slice(start, md.indexOf('\n##', start))
      const { prompt, options } = guide.details.anchors[id]!
      if (prompt[i]) expect(block).toContain('> ' + prompt[i])
      expect(block.match(/^\d+\. \*\*.*?\*\*/gm)).toEqual(options.map((row, pick) => `${pick + 1}. **${row[i]}**`))
    }
  }
  for (const point of guide.savePoints) {
    expect(md).toContain(point.purpose[i])
    for (const branch of point.branches) expect(md).toContain(branch.leadsTo[i])
  }
  for (const { title, retry } of Object.values(guide.details.events.terminals)) {
    expect(md).toContain(`### ${title[i]}\n\n${retry[i]}`)
  }
  for (const [key, event] of Object.entries(guide.details.events.events)) {
    expect(md).toContain('### ' + event.title[i])
    expect(md).toContain(event.hint[i])
    if (key.includes('-')) expect(md).not.toContain(key)
  }
})

test('all gates and eight optional menus explain skips with valid upstream destinations', () => {
  const gates = [...nodes.values()].filter((node) => node.kind === 'condition')
  expect(gates).toHaveLength(38)
  expect(guide.skipById.size).toBe(46)
  const study = guide.skipById.get('gate/seen401+120402/0')!
  expect(study.refs.map(({ label }) => label[1].split(' ')[0])).toEqual(['#130.1', '#131.2', '#133.1'])
  for (const node of gates) expect(node.skipCause?.id).toBe(node.id)
  for (const number of [85, 118]) expect(nodes.get(resolveAlias(guide, '#' + number)!)?.skipCause).toBeDefined()
  for (const cause of guide.skipCauses) {
    const linked = nodes.get(cause.id)!.skipCause!
    expect(linked.cause).toEqual(cause.cause)
    expect(linked.refs).toHaveLength(cause.refs.length)
    for (const { menu, pick, label } of linked.refs) {
      const card = guide.menus.find((item) => item.id === menu)!
      const ref = pick === undefined ? menu : card.children[pick]
      expect(ref).toBe(pick === undefined ? menu : menu + '/' + pick)
      for (const text of label) expect(resolveAlias(guide, text.split(' ')[0]!)).toBe(ref)
    }
  }
})

test('bookmarks match the ten save menus and retain zero-based answers', () => {
  expect(guide.savePoints).toHaveLength(10)
  expect([...nodes.values()].filter((node) => node.hasSavePoint)).toHaveLength(10)
  for (const { menu, chapter, branches } of guide.savePoints) {
    expect(nodes.get(menu)?.hasSavePoint).toBe(true)
    expect(guide.details.events.sections[chapter]).toBeDefined()
    expect(dayOf(guide, menu)).toBeDefined()
    for (const branch of branches) expect(nodes.get(menu + '/' + branch.pick)?.kind).toBe('choice-option')
  }
})

test('manual achievements coexist with older runs and all eleven story goals resolve', () => {
  expect(guide.achievements.map((a) => a.apiKey)).toEqual(
    Array.from({ length: 14 }, (_, i) => 'ACHIEVEMENT_' + String(i).padStart(3, '0')),
  )
  for (const [index, item] of guide.achievements.entries()) {
    if (index >= 1 && index <= 11) {
      expect(item.hidden).toBe(true)
      expect(item.marker).toBe(index)
      expect(guide.goals).toContain(item.exitId)
      expect(guide.cards[item.exitId!]).toMatchObject({ semanticKind: 'ending', marker: index })
    } else expect(item.exitId).toBeUndefined()
  }
  const run = { ...p, visits: [[guide.menus[0]!.id, 0]], goal: guide.goals[0] }
  const reload = (achievements: unknown) => restore(guide, JSON.stringify({ ...run, achievements }))
  expect(reload(undefined)).toEqual(run)
  expect(reload(['ACHIEVEMENT_002', 'unknown', 'ACHIEVEMENT_002'])).toEqual({
    ...run,
    achievements: ['ACHIEVEMENT_002'],
  })
})

test.each(languages)('projects all 163 spoiler-controlled outcomes and five articles in %s', (locale) => {
  const i = positions[locale]
  const revealed = buildNodes(guide, locale, { ...p, spoilers: true }, start, general)
  expect(guide.menus).toHaveLength(163)
  for (const { id } of guide.menus) {
    expect(nodes.get(id)?.note?.hint).toBeUndefined()
    expect(revealed.get(id)?.note?.hint).toBe(guide.details.notes[id]!.outcome![i])
  }
  const { editorial } = guide
  const samples = {
    intro: editorial.intro[0]!.heading,
    timeline: editorial.timeline[0]!.title,
    staff: editorial.staffGroups!.find((group) => group.id === 'cast')!.title,
    buy: editorial.editions[0]!.title,
    about: editorial.about.sections[0]!.heading,
  }
  for (const page of Object.keys(samples) as (keyof typeof samples)[]) {
    expect(pageRoute(`#/${locale}/${page}`)).toEqual({ locale, page })
    const html = renderToStaticMarkup(createElement(articles[page], { locale, editorial, guide }))
    expect(html).toContain('class="kg-editorial"')
    expect(html).toContain(samples[page][i])
  }
})

test('every daily and route diagram preserves all ordered ports and destinations', () => {
  expect(guide.byDay.size).toBe(24)
  expect(new Set([...guide.byDay.values()].flatMap((set) => [...set])).size).toBe(659)
  const sections = Object.keys(routes).map(
    (route) => new Set(guide.all.filter((c) => c.section === route).map((c) => c.id)),
  )
  for (const ids of [...guide.byDay.values(), ...sections]) {
    const { cards, diagram } = sliceDiagram(guide, ids)
    const { wires, boxes } = layout(cards, diagram, 'en', () => 60)
    for (const id of ids) {
      expect(boxes[id]?.width).toBe(224)
      const card = guide.cards[id]!
      if ('children' in card) {
        expect(wires.filter((w) => w.from === id).map((w) => w.to)).toEqual(card.children)
        const targets = card.children.map((child) => wires.find((w) => w.from === child)?.to)
        expect(targets).toEqual(guide.edges[id])
      }
    }
  }
})
test('aliases, gains, condition basis and cross-language search survive projection', () => {
  const menu = resolveAlias(guide, '#59')!
  expect(dayOf(guide, menu)).toBe(13)
  expect(resolveAlias(guide, '#Q59')).toBe(menu)
  expect(resolveAlias(guide, '#59.2')).toBe(menu + '/1')
  expect(nodes.get(menu + '/0')!.title).toBe(guide.cards[menu + '/0']!.title.en)
  expect(scoreBadge(guide.cards[menu + '/0']!, 'en')).toBe('Ayu +1')
  expect(languages.map((lang) => scoreBadge(guide.cards[menu + '/1']!, lang))).toEqual(['亚由 +2', 'Ayu +2', 'あゆ +2'])
  const gates = [...nodes.values()]
    .filter((n) => n.kind === 'condition')
    .flatMap((n) => n.checks)
    .join()
  for (const term of ['Ayu points ≥ 15', 'Ayu points ≥ 19', 'Nayuki cleared', 'Mai cleared'])
    expect(gates).toContain(term)
  for (const locale of languages) {
    const translated = buildNodes(guide, locale, { ...p, spoilers: true }, start, general)
    expect(translated.size).toBe(659)
    expect(search(guide, '#59', true, translated)[0]?.id).toBe(menu)
    for (const term of ['雪中寻物', 'Searching in the snow', '雪の中の探し物']) {
      expect(search(guide, term, true, translated).some((n) => n.id === menu)).toBe(true)
    }
    expect(search(guide, 'second offer of taiyaki', true, translated)[0]?.id).toBe('event/second-taiyaki')
  }
  expect(search(guide, 'second offer of taiyaki', false, nodes)).toEqual([])
})
test('all reviewed prompts find their own menu across languages, including the school entrance at #12', () => {
  const reviewed = Object.entries(guide.details.anchors).filter(([, anchor]) => anchor.prompt[0] !== null)
  expect(reviewed).toHaveLength(120)
  for (const [id, { prompt }] of reviewed) {
    const item = guide.search.find((row) => row.id === id)!
    for (const locale of languages) {
      const index = positions[locale]
      const text = prompt[index]!
      expect(item[locale]).toContain(text)
      // Two menus share Nayuki's clasped-hands prompt in all three languages.
      const count = reviewed.filter(([, anchor]) => anchor.prompt[index] === text).length
      const hits = search(guide, text, false, nodes)
      expect(hits.slice(0, count).map((hit) => hit.id)).toContain(id)
    }
  }
  const find = (q: string) => search(guide, q, false, nodes)
  for (const q of ['要不要我送你到楼门口', 'take you to the school entrance', '昇降口までなら']) {
    expect(find(q)[0]?.id).toBe(resolveAlias(guide, '#12'))
  }
  expect(find('＃８５')).toEqual(find('#85'))
  expect(find('Ｑ８５')[0]?.id).toBe(resolveAlias(guide, '#85'))
  expect(find('＃５９．２')[0]?.id).toBe(resolveAlias(guide, '#59.2'))
})

test('the Chinese guide localizes the common ending and all fourteen canonical option references', () => {
  expect(guide.cards['seen259+8348']!.title.zh).toBe('共通坏结局')
  const options = Object.values(guide.details.notes).flatMap((note) => note.options.map(([zh]) => zh))
  expect(options.filter((text) => text.includes('共通坏结局'))).toHaveLength(14)
  expect(options.join()).not.toContain('公共 Bad Ending')
})

test('unknown history keeps incompatible paths separate and never awards clears', () => {
  expect(guide.goals).toHaveLength(52)
  const goal = 'seen248+235764'
  const unknown = analyze(guide, { ...p, goal })
  expect(unknown.prerequisite).toBe('mai')
  expect(analyze(guide, { ...p, goal, mai: 0, nayuki: 1 }).prerequisite).toBe('mai')
  expect(unknown.groups).toHaveLength(2)
  expect(unknown.advice.size).toBe(0)
  expect(unknown.next).toBeUndefined()
  const makoto = analyze(guide, { ...p, goal: 'seen236+346060' })
  expect(makoto.advice.size).toBe(0)
  expect(makoto.next).toEqual([guide.aliases.get('#1'), 0])
  const path = analyze(guide, { ...p, goal, mai: 1 }).groups[0]!.path.result!
  expect(path.witness).toHaveLength(67)
  const index = path.witness.findIndex(([site]) => site === guide.aliases.get('#118'))
  expect(index).toBeGreaterThan(0)
  const visits = path.witness.slice(0, index + 1)
  const restored = restore(guide, JSON.stringify({ ...p, goal, visits, mai: 0 }))
  expect(analyze(guide, restored).run.conflict).toBe(index)
  expect(restored.visits).toEqual(visits)
  expect(() => restore(guide, JSON.stringify({ ...p, build: 0 }))).toThrow()
  expect(() => restore(guide, JSON.stringify({ ...p, visits: [[goal, 1]] }))).toThrow()
})
test('a stale tab merges only its checklist change and cannot replace a newer run', () => {
  const latest = {
    ...p,
    visits: [[guide.menus[0]!.id, 0]] as typeof p.visits,
    mai: 1 as const,
    goal: guide.goals[1]!,
    achievements: ['ACHIEVEMENT_001'],
    spoilers: true,
  }
  const { progress } = mergeProgress(latest, p, {
    check: { list: 'achievements', id: 'ACHIEVEMENT_002', checked: true },
  })
  expect(progress).toEqual({ ...latest, achievements: ['ACHIEVEMENT_001', 'ACHIEVEMENT_002'] })
  expect(mergeProgress(progress, p, { visits: [] })).toEqual({ progress, conflict: true })
  const saved = restore(guide, JSON.stringify({ ...progress, events: ['event/unpacking-spill', 'bogus', latest.goal] }))
  expect(saved.events).toEqual(['event/unpacking-spill'])
})

test('all eleven lifetime exits survive reload and a new run independently of clears, events and Steam', () => {
  const latest = {
    ...p,
    nayuki: 0 as const,
    mai: 0 as const,
    achievements: ['ACHIEVEMENT_001'],
    events: ['event/unpacking-spill'],
  }
  const reload = (exits: unknown) => restore(guide, JSON.stringify({ ...latest, exits }))
  expect(reload(undefined)).toEqual(latest)
  expect(reload([...guide.exits, ...guide.exits, ...latest.events, 'bogus']).exits).toEqual(guide.exits)
  expect(guide.exits).toHaveLength(11)
  let saved: typeof p = latest
  for (const id of guide.exits) {
    saved = mergeProgress(saved, p, { check: { list: 'exits', id, checked: true } }).progress
  }
  expect(reload(saved.exits)).toEqual({ ...latest, exits: guide.exits })
  const run = mergeProgress(saved, saved, { visits: [[guide.menus[0]!.id, 0]] }).progress
  expect(mergeProgress(run, run, { visits: [] }).progress).toEqual(saved)
  const check = { list: 'exits' as const, id: guide.exits[0]!, checked: false }
  expect(mergeProgress(saved, p, { check }).progress).toEqual({ ...latest, exits: guide.exits.slice(1) })
})

test('only the first three picks satisfy the unpacking event and later answers have no plan badges', () => {
  const goal = 'event/unpacking-spill'
  const first = analyze(guide, { ...p, goal })
  const result = first.groups[0]!.path.result!
  expect(result.eventDoneAt).toBe(3)
  expect(first.advice.size).toBe(3)
  const reached = analyze(guide, { ...p, goal, visits: result.witness.slice(0, 3) })
  expect(reached.groups[0]!.path.result?.eventDoneAt).toBe(0)
  expect(reached.advice.size).toBe(0)
  expect(nodes.get(goal)?.note).toBeUndefined()
})

test('Common recovery covers nine incoming paths and narrows down to a recorded retry', () => {
  const goal = 'seen259+8348'
  const sources = retrySources(guide, goal)
  expect(sources).toHaveLength(9)
  for (const { menu, cases } of sources) {
    expect(nodes.get(menu)?.kind).toBe('choice-menu')
    for (const item of cases) for (const [site, i] of item.steps) expect(nodes.has(site + '/' + i)).toBe(true)
  }
  expect(retryHints(guide, start.run, goal)).toEqual([])
  const visits = analyze(guide, { ...p, goal }).groups[0]!.path.result!.witness
  const exact = retryHints(guide, analyze(guide, { ...p, visits }).run, goal)
  expect(exact).toHaveLength(1)
  expect(exact[0]!.hint[1]).toContain('shopping invitation')
})

test('search ranks words, preserves aliases and indexes only visible advice', () => {
  const find = (q: string) => search(guide, q, false, nodes)
  expect(find('snow')[0]?.match).toMatch(/\bsnow\b/i)
  expect(find('15 points').filter(({ id }) => id.startsWith('gate/'))).toHaveLength(1)
  expect(find('sleepover').some(({ id }) => id === resolveAlias(guide, '#59'))).toBe(true)
  expect(find('17 points').some(({ id }) => id.startsWith('intro/'))).toBe(true)
  expect(find('#85')).toHaveLength(4)
  expect(find('#59.2')[0]?.id).toEqual(resolveAlias(guide, '#59.2'))
  expect(find('Giving up earns one point')).toEqual([])
  expect(find('[')).toEqual([])
})
test('a wrong final Ayu pick preserves the exact rollback boundary and score', () => {
  const progress = { ...p, goal: 'seen412+300626', nayuki: 0, mai: 0 } as const
  const path = analyze(guide, progress).groups[0]!.path.result!
  expect(path.required.length).toBeGreaterThan(0)
  expect(path.replaceable.length).toBeGreaterThan(0)
  const visits = path.witness.slice(0, -1)
  const site = path.witness.at(-1)![0]
  visits.push([site, 1])
  const wrong = analyze(guide, { ...progress, visits })
  expect(wrong.score).toBeGreaterThanOrEqual(19)
  expect(wrong.groups[0]!.path.keep).toBe(visits.length - 1)
  expect(wrong.groups[0]!.path.result!.witness).toEqual([[site, 0]])
  expect(wrong.run.visits.at(-1)).toEqual([site, 1])
})
test('slot dates require agreement and LZW files expose metadata only', async () => {
  const titles = { en: 'Friday, January 8', zh: '１月８日', ja: '1月8日' }
  expect(storyDay(titles)).toBe(8)
  expect(storyDay({ ...titles, ja: '1月9日' })).toBeUndefined()
  const codes = [65, ...Array.from({ length: 847 }, (_, i) => i + 257), 286]
  const data = Buffer.alloc(37 + codes.length * 2)
  data.write('SAVEDATA')
  data.write('LZW', 17)
  ;[360007, 1, codes.length, 360007].forEach((v, i) => data.writeUInt32LE(v, 21 + i * 4))
  codes.forEach((v, i) => data.writeUInt16LE(v, 37 + i * 2))
  expect(await readSlot(new File([data], 'data001.dat'))).toEqual({
    format: 'Kanon.dat/LZW',
    count: 849,
    expanded: 360007,
  })
  await expect(readSlot(new File([data], 'config.dat'))).rejects.toThrow()
  await expect(readSlot(new File([data.subarray(1)], 'data002.dat'))).rejects.toThrow()
})

test.each([
  { number: 31, closes: ['Shiori', 'Mai, Sayuri'], goals: ['seen424+100862', 'seen288+385918'] },
  { number: 118, closes: ['Mai', 'Sayuri'], goals: ['seen288+385918', 'seen248+235764'] },
])('#$number only warns against the arm that blocks the goal', ({ number, closes, goals }) => {
  const menu = resolveAlias(guide, '#' + number)!
  for (const goal of ['', ...goals]) {
    const progress = { ...p, goal, spoilers: true }
    const run = analyze(guide, progress)
    const chart = buildNodes(guide, 'en', progress, run, general)
    for (const [index, route] of closes.entries()) {
      const arm = menu + '/' + index
      const trap = goal === goals[index]
      expect(nodes.get(arm)?.note?.caution).toBe('Route split')
      expect(chart.get(arm)?.note?.caution).toBe('Closes ' + route)
      expect(chart.get(arm)?.badges?.includes('trap')).toBe(trap)
      expect(edgeState(guide, run, menu, arm, chart) === 'trap').toBe(trap)
      expect(edgeState(guide, run, arm, guide.edges[menu]![index]!, chart) === 'trap').toBe(trap)
    }
  }
})

test('direct bad endings are traps unless the player is seeking that ending', () => {
  const menu = resolveAlias(guide, '#128')!
  const bad = menu + '/0'
  const good = menu + '/1'
  expect(nodes.get(bad)?.badges).toContain('trap')
  expect(nodes.get(good)?.badges).not.toContain('trap')
  const progress = { ...p, goal: 'seen288+225194' }
  const chart = buildNodes(guide, 'en', progress, analyze(guide, progress), general)
  expect(chart.get(bad)?.badges).not.toContain('trap')
  expect(chart.get(good)?.badges).toContain('trap')
})

test.each([0, 1])('only the recorded arm %i is traversed on both sides of a join', (answer) => {
  const first = resolveAlias(guide, '#1')!
  const second = resolveAlias(guide, '#2')!
  const progress = {
    ...p,
    visits: [
      [first, answer],
      [second, 0],
    ] as typeof p.visits,
  }
  const run = analyze(guide, progress)
  const visited = buildNodes(guide, 'en', progress, run, general)
  for (const index of [0, 1]) {
    const arm = first + '/' + index
    expect(edgeState(guide, run, first, arm, visited) === 'active').toBe(index === answer)
    expect(edgeState(guide, run, arm, second, visited) === 'active').toBe(index === answer)
    expect(edgeState(guide, start, arm, second, nodes)).not.toBe('active')
  }
})

test('automatic branches follow replay, including checks with unknown prior clears', () => {
  const path = analyze(guide, { ...p, goal: 'seen248+235764', mai: 1 }).groups[0]!.path.result!
  const run = analyze(guide, { ...p, visits: path.witness.slice(0, -1) })
  expect(run.checks.size).toBeGreaterThan(0)
  for (const { gate, passed } of run.run.contexts[0]!.checks) {
    const condition = guide.cards[gate]!
    if (condition.semanticKind !== 'condition') throw Error(gate)
    for (const id of condition.children) {
      const arm = guide.cards[id]!
      if (arm.semanticKind !== 'condition-branch') throw Error(id)
      const consensus = run.run.contexts.every((c) => c.checks.some((x) => x.gate === gate && x.passed === passed))
      const active = consensus && arm.passed === passed
      expect(edgeState(guide, run, gate, id, nodes) === 'active').toBe(active)
      expect(edgeState(guide, run, id, arm.next, nodes) === 'active').toBe(active)
    }
  }
})
