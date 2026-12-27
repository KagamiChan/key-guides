import type { Meta, StoryObj } from '@storybook/react-vite'
import { within, userEvent, expect } from 'storybook/test'
import { useState } from 'react'
import { nodeSchema, type Publication, type Lang } from '@key-guides/core'
import { loadUi, m } from '@key-guides/web-kit/i18n'
import { FlowchartNodeCard, NodeDetailPanel } from '../src/nodes.tsx'
import { createGuide, type Guide } from '../src/model.ts'
import { SideSheet } from '../src/sheet.tsx'
import { planRun } from '../src/progress.ts'
import '../src/style.css'

type Data = Pick<Publication, 'manifest' | 'sections' | 'planner'>
type Args = { game: 'AIR' | 'Kanon'; locale: Lang }
export default {
  title: 'Guide/Real publications',
  args: { game: 'AIR', locale: 'en' },
  argTypes: {
    game: { control: 'radio', options: ['AIR', 'Kanon'] },
    locale: { control: 'radio', options: ['zh-CN', 'en', 'ja'] },
  },
  loaders: [
    async ({ args: { game, locale } }) => {
      await loadUi(locale)
      const data: Data = await (await fetch('./examples/' + game + '.json')).json()
      return { data }
    },
  ],
} satisfies Meta<Args>
type Story = StoryObj<Args>

function examples({ manifest, sections, planner }: Data, locale: Lang) {
  const g = createGuide(manifest, sections, locale, true, planner)
  const nodes = [...g.nodes.values()]
  const cases: { guide: Guide; id: string; name: string }[] = []
  function add(name: string, id: string, guide = g) {
    cases.push({ name, id, guide })
  }
  for (const schema of nodeSchema.options) {
    const kind = schema.shape.kind.value
    const node = nodes.find((n) => n.kind === kind)
    if (!node) throw Error('Missing real node ' + kind)
    add(kind, node.id)
  }
  add('Long title', nodes.toSorted((a, b) => g.label(b.id).length - g.label(a.id).length)[0].id)
  add(
    'Spoiler-safe ending',
    nodes.find((n) => n.kind === 'ending')!.id,
    createGuide(manifest, sections, locale, false, planner),
  )
  for (const kind of ['score', 'prompt', 'skip', 'unreachable', 'choice_effect']) {
    const node = nodes.find((n) => n.details.some((d) => d.source === 'derived' && d.fact.kind === kind))
    if (node) add(kind, node.id)
  }
  const { graph, guidance } = planner
  const seen = new Set<string>()
  for (const save of planner.saves)
    for (const row of save.rows) {
      const effect =
        save.kind === 'events'
          ? 'events'
          : save.kind === 'resume'
            ? 'resume'
            : JSON.stringify(guidance.nodes[row].changes) + ' × ' + graph.rows[row].children.length
      if (seen.has(effect)) continue
      seen.add(effect)
      const root = graph.roots.findIndex((_, i) => g.tree(i).has(row))
      add(
        effect,
        save.menu,
        createGuide(manifest, sections, locale, true, planner, new Map(), {
          root,
          rows: [row],
          picks: g.tree(root).pathTo(row)!,
        }),
      )
    }
  const edgeGroups = Map.groupBy(
    sections.flatMap((s) => [...s.edges, ...s.links]),
    (e) => e.from,
  )
  const alternatives = [...edgeGroups.values()].find((es) => es.length > 1 && es.every((e) => e.rows?.length))!
  add('Unknown history', alternatives[0].from)
  for (const [i, e] of alternatives.entries()) {
    const row = e.rows![0]
    const root = graph.roots.findIndex((_, i) => g.tree(i).has(row))
    add(
      'History ' + (i + 1),
      e.from,
      createGuide(manifest, sections, locale, true, planner, new Map(), {
        root,
        rows: [row],
        picks: g.tree(root).pathTo(row)!,
      }),
    )
  }
  for (const { root, plan } of guidance.targets) {
    const { witness, exit } = guidance.plans[plan]
    for (let i = 0; i < witness.length; i++) {
      const run = planRun(planner, { kind: 'confirmed', root, picks: witness.slice(0, i) }, exit)
      for (const [id, status] of run.status)
        if (!seen.has(status)) {
          seen.add(status)
          add(status, id, createGuide(manifest, sections, locale, true, planner, run.status, run.scope))
        }
      if (seen.has('trap') && seen.has('viable')) break
    }
  }
  const join = manifest.game === 'AIR' ? 'seen241+131190' : 'seen050+121510'
  const goal = manifest.game === 'AIR' ? 'seen241+354840' : 'seen412+300626'
  const run = planRun(planner, { kind: 'inferred', join, prior: [], root: 0, picks: [] }, goal)
  add(
    'Conflicting histories',
    join + ':0',
    createGuide(manifest, sections, locale, true, planner, run.status, run.scope),
  )
  return cases
}

function Matrix({ data, locale, details }: { data: Data; locale: Lang; details?: boolean }) {
  const [sheet, open] = useState<{ guide: Guide; id: string }>()
  const Component = details ? NodeDetailPanel : FlowchartNodeCard
  return (
    <div className="flex flex-wrap items-start gap-5">
      {examples(data, locale).map(({ name, guide, id }) => (
        <section className="max-w-lg" key={name}>
          <h3>{name}</h3>
          <Component guide={guide} node={guide.nodes.get(id)!} open={(next) => open({ guide, id: next })} />
        </section>
      ))}
      {sheet && <SideSheet {...sheet} close={() => open(undefined)} />}
    </div>
  )
}
export const Cards: Story = { render: ({ locale }, { loaded }) => <Matrix data={loaded.data} locale={locale} /> }
export const Drawers: Story = {
  render: ({ locale }, { loaded }) => <Matrix data={loaded.data} locale={locale} details />,
}
function Sheet({ data, locale }: { data: Data; locale: Lang }) {
  const [open, set] = useState(true)
  const guide = createGuide(data.manifest, data.sections, locale, true, data.planner)
  const menu = guide.nodes.get(data.planner.graph.rows[data.planner.graph.roots[0].row].site)!
  return (
    <>
      <FlowchartNodeCard guide={guide} node={menu} open={() => set(true)} />
      {open && <SideSheet guide={guide} id={menu.id} close={() => set(false)} />}
    </>
  )
}
const renderSheet: Story['render'] = ({ locale }, { loaded }) => <Sheet data={loaded.data} locale={locale} />
export const Initial: Story = { render: renderSheet }
function historyPlay(action: 'back' | 'forward' | 'branch'): NonNullable<Story['play']> {
  return async ({ canvasElement, args: { locale } }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    const back = dialog.getByRole('button', { name: '← ' + m.ui_back({}, { locale }) })
    const next = dialog.getByRole('button', { name: m.ui_forward({}, { locale }) + ' →' })
    await userEvent.click(dialog.getAllByRole('link')[0])
    await userEvent.click(back)
    await expect(next).toBeEnabled()
    if (action === 'back') return
    await userEvent.click(action === 'forward' ? next : dialog.getAllByRole('link')[1])
    await expect(next).toBeDisabled()
    await expect(back).toBeEnabled()
  }
}
export const Back: Story = { render: renderSheet, play: historyPlay('back') }
export const Forward: Story = { render: renderSheet, play: historyPlay('forward') }
export const Branched: Story = { render: renderSheet, play: historyPlay('branch') }
