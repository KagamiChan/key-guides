// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { air } from '@key-guides/air'
import { kanon } from '@key-guides/kanon'
import { compile } from '@key-guides/compiler'
import { forward, type PlannerArtifact, type PublicationManifest } from '@key-guides/core'
import { loadUi, m } from '@key-guides/web-kit/i18n'
import {
  CompanionPanel,
  chapterGoals,
  createGuide,
  entryNote,
  planRun,
  semanticBlocks,
  useProgress,
  type ProgressStore,
} from '../src/index.ts'

const { planner, sections, manifest } = compile(air)
const opts = { locale: 'en' } as const
beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  await loadUi('en')
})
beforeEach(() => localStorage.clear())

test('linked goals resume the projected prefix without granting direct bird roots its choices', () => {
  const goal = 'event:seen163+280296:1'
  const path = planRun(planner, { kind: 'confirmed', root: 0, picks: [] }, goal).eventPath!
  const split = path.findIndex(([s]) => s.startsWith('seen163+'))
  expect(split).toBeGreaterThan(0)
  const linked = { root: 0, picks: path.slice(0, split) }
  const root = planRun(planner, { kind: 'confirmed', ...linked }, goal).current!.nextRoot!
  expect(chapterGoals(planner, root).has(goal)).toBe(false)
  const resume = { kind: 'confirmed' as const, root, picks: [], linked }
  expect(planRun(planner, resume, goal).eventPath).toEqual(path.slice(split))
  expect(planRun(planner, { ...resume, picks: path.slice(split) }, goal).eventHit).toBe(true)
  const wrong = structuredClone(linked)
  wrong.picks.find(([s]) => s === 'seen190+102110')![1] = 2
  const lost = planRun(planner, { ...resume, linked: wrong }, goal)
  expect(lost.unreachable).toBe(true)
  expect(lost.scope?.recovery?.loss).toMatchObject({
    menu: 'seen190+102110',
    pick: 2,
    alternative: 1,
    beforeLink: true,
  })
  const { save, loss } = lost.scope!.recovery!
  expect(save).toMatchObject({ menu: loss.menu, step: loss.step, beforeLink: true })
  expect([...wrong.picks.slice(0, save!.step), ...save!.suffix]).toEqual(path)
})

test('a same-site diamond stays ambiguous until earlier picks are checked, confirmed and undone', async () => {
  const first = 'seen170+28458',
    join = 'seen170+49474'
  const [goal, lost] = manifest.exits
  const rows = [
    { site: first, children: [1, 2] },
    { site: join, children: [3, 4] },
    { site: join, children: [4, 3] },
    { site: goal, children: [] },
    { site: lost, children: [] },
  ]
  const exits = [[goal, lost], [goal, lost], [goal, lost], [goal], [lost]]
  const p: PlannerArtifact = {
    ...planner,
    graph: { ...planner.graph, rows, roots: [{ scene: 'start', row: 0, entry: 0, history: 0 }] },
    guidance: {
      groups: [],
      requiredBits: {},
      plans: [],
      targets: [],
      nodes: rows.map((r, i) => ({
        next: [],
        changes: { exits: i === 1 || i === 2, carry: false },
        reachable: { exits: exits[i], carry: [] },
        choices: r.children.map((j) => ({
          excludes: exits[i].filter((e) => !exits[j].includes(e)),
          routes: [],
          commitsTo: null,
        })),
      })),
    },
  }
  const div = document.createElement('div')
  const root = createRoot(div)
  let store: ProgressStore
  function Panel() {
    store = useProgress(manifest, 'dream')
    const run = planRun(p, store.history, goal)
    const guide = createGuide(manifest, sections, 'en', true, p, run.status, run.scope)
    return <CompanionPanel guide={guide} run={run} store={store} join={join} />
  }
  await act(async () => root.render(<Panel />))
  const click = async (label: string) =>
    act(async () => {
      ;[...div.querySelectorAll('button')].find((b) => b.textContent === label)!.click()
    })
  await click(m.ui_join({}, opts))
  expect(div.querySelectorAll('button[data-status=risk]')).toHaveLength(2)
  expect(div.querySelector('button[data-status]')!.textContent).not.toContain('→')
  expect(div.querySelector('[role=alert]')).toBeNull()
  const label = createGuide(manifest, sections, 'en').label
  await click(label(first + ':1'))
  expect(div.querySelector('button[data-status=trap]')?.textContent).toContain(label(join + ':0'))
  expect(div.querySelector('button[data-status=viable]')?.textContent).toContain(label(join + ':1'))
  await click(m.ui_confirm({}, opts))
  expect(store!.history).toEqual({ kind: 'confirmed', root: 0, picks: [[first, 1]] })
  await click(m.ui_undo({}, opts))
  expect(store!.history).toMatchObject({ kind: 'confirmed', picks: [] })
  await act(async () => root.unmount())
})

test('converged exit rows do not turn a possible event hit into a confirmed one', () => {
  const history = { kind: 'inferred' as const, join: 'seen285+273502', root: 0, prior: [], picks: [] }
  const run = planRun(planner, history, 'event:seen285+225046:1')
  expect(run.scope!.rows).toHaveLength(1)
  expect(run).toMatchObject({ feasibility: 'possible', hitScope: 'possible', eventHit: false, partial: true })
  expect(run.eventPath).toBeUndefined()
  expect(run.scope!.recovery).toBeUndefined()
})

test('the AIR and Kanon counterexamples reject unsafe picks and false impossibility', () => {
  const k = compile(kanon)
  for (const [p, join, goal] of [
    [planner, 'seen241+131190', 'seen241+354840'],
    [k.planner, 'seen050+121510', 'seen412+300626'],
    [k.planner, 'seen090+267412', 'seen412+300626'],
  ] as const) {
    const run = planRun(p, { kind: 'inferred', join, root: 0, prior: [], picks: [] }, goal)
    expect(run.scope!.rows.length).toBeGreaterThan(1)
    expect(run.unreachable).toBe(false)
    expect(run.plan).toBeUndefined()
    if (!join.startsWith('seen090')) expect(run.status.get(join + ':0')).toBe('risk')
    else expect(run).toMatchObject({ partial: true, feasibility: 'possible' })
  }
  const guide = (root?: number) =>
    createGuide(
      k.manifest,
      k.sections,
      'en',
      true,
      k.planner,
      new Map(),
      root === undefined ? undefined : { root, rows: [root], picks: [] },
    )
  function skips(id: string, root?: number) {
    const g = guide(root)
    return semanticBlocks(g, g.nodes.get(id)!).filter((b) => b.detail?.purpose === 'prerequisite')
  }
  const common = skips('seen050+66504')
  expect(common.length).toBeGreaterThan(0)
  expect(common.every((b) => b.detail?.scope.kind === 'roots' && b.detail.scope.roots.length === 4)).toBe(true)
  const different = skips('seen248+262496')
  expect(different.map((b) => b.roots)).toContainEqual([0, 1, 2, 3])
  expect(different.map((b) => b.roots)).toContainEqual([2, 3])
  const rules = different.flatMap((b) => b.lines.map((line) => JSON.stringify(line)))
  expect(new Set(rules).size).toBe(rules.length)
  expect(skips('seen166+86984', 0)).toHaveLength(0)
  expect(skips('seen166+86984', 1)).toHaveLength(1)
  const root = 0
  const tree = forward(k.planner.graph, k.planner.graph.roots[root].row)
  for (const row of [12051, 12471]) {
    const picks = tree.pathTo(row)!
    const run = planRun(k.planner, { kind: 'confirmed', root, picks }, '')
    const current = createGuide(k.manifest, k.sections, 'en', false, k.planner, run.status, run.scope)
    const menu = current.nodes.get('seen180+183238')!
    const lines = semanticBlocks(current, current.nodes.get(menu.id + ':0')!).flatMap((b) => b.lines)
    const references = lines.flat().flatMap((item) => (typeof item === 'string' ? [] : [item.id]))
    expect(references).toContain('seen130+158864:1')
    expect(references).toContain('seen160+213314:1')
    expect(lines.flat()).toContain(m.ui_threshold({ minimum: 19 }, opts))
    expect(semanticBlocks(current, menu).some((b) => b.detail?.purpose === 'advice')).toBe(row === 12051)
    expect(current.eligible(k.planner.saves.find((s) => s.menu === 'seen110+173686')!)).toEqual([])
  }
  const save = guide().nodes.get('seen110+173686')!
  const blocks = semanticBlocks(guide(), save)
  const lines = blocks.flatMap((b) => b.lines)
  expect(
    blocks.flatMap((b) => b.examples ?? []).some((e) => e.steps.some((t) => t.id && !t.id.startsWith(save.id))),
  ).toBe(true)
  expect(new Set(lines.map((line) => JSON.stringify(line))).size).toBe(lines.length)
  expect(JSON.stringify(lines)).not.toMatch(/R1200[12]|Histories \d/)
})

test('entry sources resolve before planner loading and keep the same spoiler policy', () => {
  for (const publication of [{ manifest, sections, planner }, compile(kanon)]) {
    const { manifest: data, sections: all, planner: p } = publication
    const section = data.entry.kind === 'carry' ? data.entry.section : data.sections[0].id
    const expected = p.handoff ? [p.handoff.source, p.handoff.heardPick[0]] : p.historyAxes.map((a) => a.exit)
    for (const reveal of [false, true]) {
      const initial = createGuide(
        data,
        all.filter((s) => s.id === section),
        'en',
        reveal,
      )
      const full = createGuide(data, all, 'en', reveal, p)
      const clears = data.chapterUnlocks
        .filter((rule) => rule.section === section)
        .flatMap((rule) => rule.sources.map((source) => source.ref.id))
      expect(entryNote(initial, section).filter((part) => typeof part !== 'string')).toEqual(
        [...clears, ...expected].map(full.link),
      )
    }
  }
})

test('rendered detail lines stay distinct across every chapter', () => {
  for (const publication of [{ manifest, sections, planner }, compile(kanon)]) {
    const g = createGuide(publication.manifest, publication.sections, 'en', false, publication.planner)
    for (const node of g.nodes.values()) {
      const lines = semanticBlocks(g, node).flatMap((b) =>
        b.lines.map((line) => line.map((t) => (typeof t === 'string' ? t : t.label)).join('')),
      )
      expect(new Set(lines).size, node.id).toBe(lines.length)
      expect(lines.join('\n'), node.id).not.toMatch(/\bR\d+\b|\bEnding \d+\b|Script marker/)
    }
  }
})

test('each carry class is a conditional start with its own chapter goals', () => {
  const { graph, handoff } = planner
  const tree = forward(graph, graph.roots[0].row)
  const later = 'seen420+355798'
  for (const heard of [false, true]) {
    const row = tree.queue.find((i) => graph.rows[i].site === handoff!.source && graph.heard.includes(i) === heard)!
    const history = { kind: 'confirmed' as const, root: 0, picks: tree.pathTo(row)! }
    const run = planRun(planner, history, later)
    expect(chapterGoals(planner, 0).has(later)).toBe(false)
    expect(run.unreachable).toBe(false)
    const next = run.current!.nextRoot!
    expect(graph.roots[next].history).toBe(Number(heard))
    expect(chapterGoals(planner, next).has(later)).toBe(true)
    expect(planRun(planner, history, 'seen241+354840').unreachable).toBe(true)
  }
})

test('legacy progress survives translation changes and a removed answer retains only the valid prefix', async () => {
  const key = 'key-guides:AIR:' + manifest.hash + ':'
  const picks = planner.guidance.plans[planner.guidance.targets.find((t) => t.root === 0)!.plan].witness.slice(0, 2)
  const pin = picks[0][0],
    section = manifest.owners[pin]
  const goal = manifest.exits[0]
  localStorage.setItem(key + 'history', JSON.stringify({ kind: 'confirmed', root: 0, picks }))
  localStorage.setItem(key + 'goal', goal)
  localStorage.setItem(key + 'pin:' + section, pin)
  localStorage.setItem(key + 'check:' + goal, '1')
  let store: ProgressStore
  function Progress({ data }: { data: PublicationManifest }) {
    store = useProgress(data, section)
    return null
  }
  const root = createRoot(document.createElement('div'))
  const data = structuredClone(manifest)
  data.hash = 'a'.repeat(64)
  data.sections[0].label.en = 'New heading'
  await act(async () => root.render(<Progress data={data} />))
  expect(store!.history).toMatchObject({ picks })
  expect(store!.goal).toBe(goal)
  expect(store!.pin).toBe(pin)
  expect(store!.checklist.has(goal)).toBe(true)
  const updated = structuredClone(planner)
  const row = updated.graph.rows[updated.graph.roots[0].row].children[picks[0][1]]
  updated.graph.rows[row].children.length = picks[1][1]
  expect(planRun(updated, store!.history, goal).repair).toEqual({
    kind: 'confirmed',
    root: 0,
    picks: picks.slice(0, 1),
  })
  const removed = { ...data, hash: 'b'.repeat(64), exits: [], owners: {} }
  await act(async () => root.render(<Progress data={removed} />))
  expect(store!.pin).toBe('')
  expect(store!.goal).toBe('')
  await act(async () => root.unmount())
})

test('conflicting legacy histories require a deliberate selection', async () => {
  const histories = [0, 1].map((root) => ({ kind: 'confirmed', root, picks: [] }))
  histories.forEach((h, i) =>
    localStorage.setItem('key-guides:AIR:' + String(i).repeat(64) + ':history', JSON.stringify(h)),
  )
  let store: ProgressStore
  function Progress() {
    store = useProgress(manifest, 'dream')
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Progress />))
  expect(store!.history.kind).toBe('unknown')
  expect(store!.imports).toHaveLength(2)
  const selected = store!.imports[1]
  await act(async () => store.update(selected))
  expect(store!.imports).toHaveLength(0)
  expect(store!.history).toEqual(selected)
  await act(async () => root.unmount())
})
