// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { test, expect, beforeAll, vi } from 'vitest'
import { air } from '@key-guides/air'
import { compile } from '@key-guides/compiler'
import { localize, referenceId, type GuideNode, type ReferenceToken } from '@key-guides/core'
import { publicationSource } from '@key-guides/web-kit/publication'
import { loadUi, m } from '@key-guides/web-kit/i18n'
import {
  ChapterMarkdown,
  semanticBlocks,
  CommentSegments,
  createGuide,
  FlowchartNodeCard,
  FlowchartView,
  NodeDetailPanel,
  SideSheet,
  planRun,
  searchIndex,
  useProgress,
  type ProgressStore,
} from '../src/index.ts'
const { manifest, sections, planner, search } = compile(air)
const g = createGuide(manifest, sections, 'en', true, planner)
const nodes = [...g.nodes.values()]
const opts = { locale: 'en' } as const
beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  await loadUi('en')
})
function render(element: React.ReactNode) {
  const container = document.createElement('div')
  container.innerHTML = renderToString(element)
  return container
}
test('real chart labels and detail blocks follow the active visibility policy', () => {
  for (const kind of ['menu', 'option', 'ending', 'event'] as const) {
    const node = nodes.find((n) => n.kind === kind)!
    const card = render(<FlowchartNodeCard node={node} guide={g} />).querySelector('button')!
    expect(card.textContent).toContain(g.label(node.id))
    const detail = render(<NodeDetailPanel node={node} guide={g} />)
    expect(detail.querySelector('a')?.getAttribute('href')).toMatch(/^\/en\/guide\//)
    for (const d of node.details)
      if (d.source === 'derived' && d.fact.kind === 'prompt') {
        expect(card.textContent).not.toContain(d.fact.text.en)
        expect(detail.textContent).toContain(d.fact.text.en.replace(/^@([^@]+)@/, '$1' + g.sep))
      }
  }
})
test('skip chips, save outcomes and scoped guidance survive Markdown serialization', () => {
  const menu = nodes.find(
    (n) => n.kind === 'menu' && n.details.some((d) => d.source === 'derived' && d.fact.kind === 'skip'),
  )!
  const detail = render(<NodeDetailPanel node={menu} guide={g} />)
  const skip = detail.querySelector('[data-purpose=prerequisite]')!
  expect(skip.textContent).toContain(m.ui_skip({}, opts))
  const href = skip.querySelector('a')!.getAttribute('href')
  const md = ChapterMarkdown(g, manifest.owners[menu.id], 'https://guide.test')
  expect(md).toContain('https://guide.test' + href)
  const fork = g.nodes.get(planner.saves[0].menu)!
  const advice = render(<NodeDetailPanel node={fork} guide={g} />).querySelector('[data-purpose=advice]')
  expect(advice?.querySelectorAll('a').length).toBeGreaterThan(1)
  const hidden = createGuide(manifest, sections, 'en', false, planner)
  const ending = nodes.find((n) => n.kind === 'ending' && n.name === 'misuzu-dawn')!
  const text = ChapterMarkdown(hidden, manifest.owners[ending.id], 'https://guide.test')
  expect(text).not.toContain(g.label(ending.id))
  expect(text).toContain(hidden.label(ending.id))
  const event = 'event:seen163+280296:1'
  for (const section of ['dream', 'air']) {
    const markdown = ChapterMarkdown(hidden, section, 'https://guide.test')
    expect(markdown).toContain(hidden.label(event))
    expect(markdown).not.toContain(g.label(event))
    expect(markdown).not.toContain('rice-cooker')
  }
})
test('ambiguous inline chips preserve section identity and zero-based picks', () => {
  const refs: ReferenceToken[] = sections.slice(0, 2).map((s) => ({
    section: s.id,
    label: localize(() => 'A'),
    ref: { kind: 'choice', id: s.nodes.find((n) => n.kind === 'menu')!.id, index: 0 },
  }))
  const links = render(<CommentSegments guide={g} segments={refs} />).querySelectorAll('a')
  for (const [i, t] of refs.entries()) {
    expect(links[i].textContent).toContain(g.titles.get(t.section))
    expect(links[i].hash).toBe('#' + encodeURIComponent(referenceId(t.ref)))
  }
})
test('sheet history moves back, forward and branches, then restores keyboard focus', async () => {
  const menu = nodes.find((n): n is Extract<GuideNode, { kind: 'menu' }> => n.kind === 'menu' && n.options.length > 1)!
  const opener = document.createElement('button')
  document.body.append(opener)
  opener.focus()
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<SideSheet guide={g} id={menu.id} close={() => {}} />))
  const button = (text: string) =>
    [...document.querySelectorAll('button')].find((el) => el.textContent?.includes(text))!
  const click = async (el: HTMLElement) => act(async () => el.click())
  const choice = (i: number) =>
    document.querySelector<HTMLAnchorElement>('a[href="' + g.href(g.link(menu.options[i])) + '"]')!
  const back = button(m.ui_back({}, opts)),
    next = button(m.ui_forward({}, opts))
  expect(back.disabled).toBe(true)
  await click(choice(0))
  await click(back)
  expect(next.disabled).toBe(false)
  await click(next)
  expect(document.querySelector('article h2')!.textContent).toContain(g.label(menu.options[0]))
  await click(back)
  await click(choice(1))
  expect(next.disabled).toBe(true)
  await act(async () => root.unmount())
  await vi.waitFor(() => expect(document.activeElement).toBe(opener))
  opener.remove()
})
test('client hydration, independent checklist merges and conflicting histories', async () => {
  const key = 'key-guides:AIR:v1:'
  const saved = JSON.stringify({ kind: 'confirmed', root: 0, picks: [] })
  localStorage.setItem(key + 'history', saved)
  let store: ProgressStore
  function Progress() {
    store = useProgress(manifest, 'dream')
    return <p>{store.history.kind}</p>
  }
  const div = render(<Progress />)
  expect(div.textContent).toBe('unknown')
  const errors = vi.fn()
  let root: ReturnType<typeof hydrateRoot>
  await act(async () => {
    root = hydrateRoot(div, <Progress />, { onRecoverableError: errors })
  })
  expect(errors).not.toHaveBeenCalled()
  expect(div.textContent).toBe('confirmed')
  await act(async () => store.check('one', true))
  localStorage.setItem(key + 'check:two', '1')
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key: key + 'check:two', newValue: '1' }))
  })
  expect([...store!.checklist]).toEqual(['one', 'two'])
  localStorage.setItem(key + 'history', JSON.stringify({ kind: 'inferred', root: 2, picks: [] }))
  await act(async () => store.update({ kind: 'unknown' }))
  expect(store!.conflict?.kind).toBe('inferred')
  expect(store!.history.kind).toBe('confirmed')
  await act(async () => root.unmount())
})
test('exact menu search, prompt lookup and current-row planning use published IDs', async () => {
  const query = await searchIndex(g, search)
  const menu = nodes.find((n) => n.kind === 'menu' && n.label.en.split(g.sep)[0] === '#1')!
  expect(query('1').map((d) => d.id)).toEqual([menu.id])
  const prompt = menu.details.find((d) => d.source === 'derived' && d.fact.kind === 'prompt')
  if (prompt?.source !== 'derived' || prompt.fact.kind !== 'prompt') throw Error('Expected a real prompt')
  expect(query(prompt.fact.text.en, 'menu').map((d) => d.id)).toContain(menu.id)
  const plan = planner.guidance.plans[planner.guidance.targets.find((t) => t.root === 0)!.plan]
  const run = planRun(planner, { kind: 'confirmed', root: 0, picks: [] }, plan.exit)
  expect(run.plan?.witness).toEqual(plan.witness)
  expect(run.status.get(menu.id + ':' + plan.witness[0][1])).toMatch(/required|forced|sample|equivalent/)
})

test('chapter loads resolve cross-section skip references without requesting planner or search', async () => {
  const requests: string[] = []
  const source = publicationSource(new URL('https://example.test/' + manifest.hash + '/'), async (url) => {
    const file = url.pathname.split('/').at(-1)!
    requests.push(file)
    const data = file === 'manifest.json' ? manifest : sections.find((s) => s.id + '.json' === file)
    if (!data) throw Error(file)
    return Response.json(data)
  })
  const chapter = await source.chapter(await source.manifest(), 'misuzu')
  const guide = createGuide(manifest, chapter, 'en')
  for (const node of chapter[0].nodes) semanticBlocks(guide, node)
  expect(requests).toEqual(['manifest.json', 'misuzu.json', 'dream.json'])
  await expect(source.section(manifest, '../planner')).rejects.toThrow()
})
test('only the destination for the active menu occurrence appears in detail', () => {
  const edges = sections.flatMap((s) => [...s.edges.filter((e) => e.kind === 'flow'), ...s.links])
  const option = nodes.find((n) => n.kind === 'option' && edges.filter((e) => e.from === n.id).length > 1)!
  const [first, other] = edges.filter((e) => e.from === option.id)
  const scoped = createGuide(manifest, sections, 'en', true, planner, new Map(), {
    root: 0,
    rows: [first.rows![0]],
    picks: [],
  })
  const links = semanticBlocks(scoped, option)
    .at(-1)!
    .lines.flat()
    .flatMap((t) => (typeof t === 'string' ? [] : [t.id]))
  expect(links).toContain(first.to)
  expect(links).not.toContain(other.to)
})

test('chart and reading share conditional successors and cross-section navigation', () => {
  const section = sections.find((s) => s.id === 'dream')!
  const from = 'seen170+96962:2'
  const chart = (guide: ReturnType<typeof createGuide>) => render(<FlowchartView section={section} guide={guide} />)
  const all = chart(g)
  const check = 'seen170+109764'
  expect([...all.querySelectorAll('[data-from="' + from + '"]')].map((p) => p.getAttribute('data-to'))).toEqual([check])
  expect(all.querySelectorAll('[data-from="' + check + '"]')).toHaveLength(2)
  expect(g.label(check + ':0')).toBe(m.ui_yes({}, opts))
  const cross = section.links.find((e) => e.from === 'seen230+317108:1')!
  expect(all.querySelector('a[href="' + g.href(g.link(cross.to)) + '"]')).toBeTruthy()
  for (const [row, to] of [
    [555, 'seen170+136824'],
    [558, 'seen170+112668'],
  ] as const) {
    const guide = createGuide(manifest, sections, 'en', true, planner, new Map(), { root: 0, rows: [row], picks: [] })
    const paths = chart(guide).querySelectorAll('[data-from^="' + check + ':"]')
    expect([...paths].map((p) => p.getAttribute('data-to'))).toEqual([to])
    const lines = semanticBlocks(guide, guide.nodes.get(check)!).at(-1)!.lines
    expect(
      lines
        .flat()
        .filter((t) => typeof t !== 'string')
        .map((t) => t.id),
    ).toEqual(['seen170+49474:1', check + (row === 558 ? ':0' : ':1'), to])
  }
})
test('hidden names contribute no search tokens, ranks or snippets', async () => {
  const safe = createGuide(manifest, sections, 'en', false)
  const id = 'seen241+415282'
  const query = await searchIndex(safe, search)
  expect(query('dawn', 'ending')).toEqual([])
  const hit = query('Misuzu', 'ending').find((d) => d.id === id)!
  expect(hit.text).toBe(safe.label(id))
  expect(JSON.stringify(hit)).not.toContain(g.label(id))
  expect((await searchIndex(g, search))('dawn', 'ending').map((d) => d.id)).toEqual([id])
})
test('identical choices keep their distinct indices and targets', () => {
  const ids = [0, 1, 2].map((i) => 'seen230+145892:' + i)
  expect(new Set(ids.map((id) => g.nodes.get(id)!.label.en)).size).toBe(1)
  expect(new Set(ids.map((id) => g.link(id).label)).size).toBe(3)
  expect(new Set(ids.map((id) => g.href(g.link(id)))).size).toBe(3)
})
