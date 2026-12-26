import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup as render } from 'react-dom/server'
import {
  ChapterReadingView,
  CompanionPanel,
  DateRail,
  FlowchartCanvas,
  FlowchartNodeCard,
  NodeDetailSheet,
  RouteMark,
  SlotMetadataReviewCard,
  messages,
  pushHistory,
  type Badge,
  type GuideNode,
  type NodeKind,
} from '../src'

const base = {
  chapter: 'January 17',
  title: 'Crossroads',
  note: { title: 'Reminder', outcome: 'Save here', hint: 'Turn left', background: 'Context' },
}
const options = [
  { id: 'a', index: 0, label: 'Wait' },
  { id: 'b', index: 1, label: 'Wait' },
]
const examples = {
  'choice-menu': { ...base, id: 'menu', kind: 'choice-menu', options },
  'choice-option': {
    ...base,
    id: 'b',
    kind: 'choice-option',
    index: 1,
    title: 'Wait',
    menu: { id: 'menu', label: 'Prompt' },
  },
  condition: {
    ...base,
    id: 'test',
    kind: 'condition',
    checks: ['Snow', 'Sun'],
    result: 'Automatic outcome',
    branches: [{ id: 'arm', label: 'Both' }],
  },
  'condition-branch': {
    ...base,
    id: 'arm',
    kind: 'condition-branch',
    condition: { id: 'test', label: 'Precondition' },
    result: 'Continue',
  },
  ending: { ...base, id: 'end', kind: 'ending', tone: 'positive', summary: 'Summary' },
  event: { ...base, id: 'day', kind: 'event', date: true, description: 'Arrival' },
} satisfies { [K in NodeKind]: GuideNode & { kind: K } }
const details = {
  'choice-menu': '1. Wait',
  'choice-option': 'Prompt',
  condition: 'Automatic outcome',
  'condition-branch': 'Precondition',
  ending: 'Summary',
  event: 'Arrival',
}
const nodes = new Map(Object.values(examples).map((n) => [n.id, n]))
const actions = { locale: 'en', onSelect: vi.fn() } as const

describe.each(Object.values(examples))('$kind', (node) => {
  it.each(['en', 'zh', 'ja'] as const)('renders a named, prose-free %s button and navigable sheet', (locale) => {
    const t = messages[locale]
    const title = node.kind === 'choice-option' ? '2. Wait' : node.title
    const card = render(<FlowchartNodeCard node={node} locale={locale} current onSelect={vi.fn()} />)
    expect(card).toContain('<button type="button"')
    expect(card).toContain('aria-current="location"')
    expect(card).toContain(t[node.kind])
    expect(card).toContain(title)
    expect(card).not.toContain(details[node.kind])
    expect(card).not.toContain('Save here')
    const sheet = render(
      <NodeDetailSheet
        nodes={nodes}
        locale={locale}
        history={{ entries: [node.id], index: 0 }}
        onHistoryChange={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(sheet).toContain(`<aside class="kg-sheet" lang="${locale}" aria-label="${title}"`)
    expect(sheet).toContain(`>${t[node.kind]} · ${node.chapter}</div>`)
    expect(sheet).toContain(details[node.kind])
    expect(sheet.match(/disabled=""/g)).toHaveLength(2)
    for (const label of [t.back, t.forward, t.close]) expect(sheet).toContain(`aria-label="${label}"`)
    expect(sheet).toContain(`${t.note} · Reminder`)
    expect(sheet.indexOf('Save here')).toBeLessThan(sheet.indexOf('Turn left'))
    expect(sheet.indexOf('Turn left')).toBeLessThan(sheet.indexOf('Context'))
    if (node.kind === 'condition') expect(sheet).toMatch(/Snow.*Sun.*Automatic outcome/)
    if (node.kind === 'choice-menu') expect(sheet).toMatch(/1\. Wait.*2\. Wait/)
  })
})

it('displays independent planner and recorded badges with a visible current marker', () => {
  const badges: Badge[] = [
    'required',
    'free',
    'selectedPath',
    'trap',
    'risk',
    'return',
    'visited',
    'met',
    'skipped',
    'unknown',
  ]
  const card = render(<FlowchartNodeCard node={{ ...examples['choice-option'], badges }} {...actions} current />)
  for (const label of [
    'Required',
    'Free',
    'Selected Path',
    'Trap',
    'Risk',
    'Return',
    'Visited',
    'Met',
    'Skipped',
    'Unknown',
  ]) {
    expect(card).toContain(label)
  }
  expect(card).toContain('data-path="trap"')
  expect(card).toContain('Current location')
})

it('truncates the forward stack when a different link is opened', () => {
  const start = { entries: ['menu', 'b', 'test'], index: 1 }
  expect(pushHistory(start, 'b')).toBe(start)
  expect(pushHistory(start, 'arm')).toEqual({ entries: ['menu', 'b', 'arm'], index: 2 })
  const sheet = render(
    <NodeDetailSheet nodes={nodes} locale="en" history={start} onHistoryChange={vi.fn()} onClose={vi.fn()} />,
  )
  expect(sheet).not.toContain('disabled=""')
})

it('keeps plan and trap arrows paired with their edges and links the reading alternative', () => {
  const html = render(
    <FlowchartCanvas
      {...actions}
      nodes={[]}
      size={{ width: 800, height: 600 }}
      readingHref="#read"
      edges={[
        { id: 'p', path: 'M0 0H1', state: 'plan' },
        { id: 't', path: 'M0 0H1', state: 'trap' },
      ]}
    />,
  )
  for (const state of ['plan', 'trap']) {
    expect(html).toContain(`fill="var(--${state}-foreground)"`)
    expect(html).toContain(`stroke="var(--${state}-foreground)"`)
  }
  expect(html.match(/stroke-dasharray/g)).toHaveLength(1)
  expect(html).toContain('href="#read"')
  expect(html).toContain('tabindex="0"')
})

it('paints one tip per landing, with a recorded answer above advice and ordinary arms', () => {
  const node: GuideNode = { ...examples['choice-option'], badges: ['visited'] }
  const html = render(
    <FlowchartCanvas
      {...actions}
      readingHref="#read"
      nodes={[{ node, x: 0, y: 0, height: 60 }]}
      size={{ width: 800, height: 600 }}
      edges={[
        { id: 'record', from: 'b', to: 'join', path: 'M1 60V100' },
        { id: 'advice', from: 'a', to: 'join', path: 'M1 60V100', state: 'plan' },
        { id: 'next', from: 'p', to: 'end', path: 'M2 60V100', state: 'plan' },
        { id: 'neutral', from: 'n', to: 'end', path: 'M2 60V100' },
      ]}
    />,
  )
  const paths = html.match(/<path data-from[^>]+/g)!
  expect(paths.map((path) => path.match(/data-from="(.*?)"/)![1])).toEqual(['n', 'a', 'p', 'b'])
  expect(paths.map((path) => path.includes('marker-end'))).toEqual([false, false, true, true])
  expect(paths[0]).toContain('stroke-width="1.5"')
  expect(paths[2]).toContain('stroke-width="2.5"')
  expect(paths[3]).toContain('stroke-width="3"')
})

it('keeps menu, date and answer references in indivisible spans', () => {
  const node = { ...examples['choice-menu'], title: '#118 · 07-18  Return to #44.2' }
  const html = render(<FlowchartNodeCard {...actions} node={node} width={130} />)
  for (const token of ['#118', '07-18', '#44.2']) expect(html).toContain(`class="kg-number">${token}</span>`)
})

it('keeps zero-choice overviews free of invented choices', () => {
  const html = render(<ChapterReadingView {...actions} nodes={[]} title="First Sky" overview="Overview" />)
  expect(html).toContain('Overview')
  expect(html).not.toContain('<button')
})

it('uses measured widths in the chart and map, with independent pin and inspection states', () => {
  const html = render(
    <FlowchartCanvas
      {...actions}
      nodes={[examples['choice-menu'], examples.condition].map((node, i) => ({
        node,
        x: 8 + 170 * i,
        y: 32,
        width: 154,
        height: 60,
      }))}
      size={{ width: 340, height: 124 }}
      currentId="menu"
      inspectedId="test"
      readingHref="#read"
      hideReadingLink
      edges={[]}
    />,
  )
  expect(html).not.toContain('href="#read"')
  expect(html.match(/width:154px/g)).toHaveLength(2)
  expect(html.match(/width="154"/g)).toHaveLength(2)
  expect(html).toContain('data-node="menu" style="width:154px" aria-current="location"')
  expect(html).toContain('data-node="test" data-inspected=""')
  expect(html).toContain('aria-label="Note"')
  expect(html).not.toContain('Save here')
})

it('groups answers by their menu in source order and shows one shared notice', () => {
  const second = examples['choice-option']
  const html = render(
    <ChapterReadingView
      {...actions}
      title="Reading"
      overview="Overview"
      nodes={[
        second,
        examples['choice-menu'],
        { ...second, id: 'a', index: 0 },
        examples.condition,
        examples['condition-branch'],
      ]}
      onLocateInChart={vi.fn()}
      navigation={<a href="#next">Next section</a>}
    />,
  )
  expect(html.match(/<article/g)).toHaveLength(2)
  expect(html.match(/Save here/g)).toHaveLength(1)
  expect(html.match(/Locate in chart/g)).toHaveLength(2)
  expect(html).toMatch(/1\. Wait.*2\. Wait.*<details>.*Snow.*Sun.*Both.*Next section/)
})

it('shows a branch destination once with its pin and badge, keeping distinct results', () => {
  const branch = examples['condition-branch']
  const html = render(
    <ChapterReadingView
      {...actions}
      title="Reading"
      overview="Overview"
      pin={{ id: branch.id, set: vi.fn(), failed: false }}
      nodes={[
        {
          ...examples.condition,
          branches: [
            { id: branch.id, label: 'Yes → Continue' },
            { id: 'other', label: 'No' },
          ],
        },
        { ...branch, title: 'Yes', result: 'Yes → Continue', badges: ['selectedPath'] },
        { ...branch, id: 'other', title: 'No', result: 'Start over' },
      ]}
    />,
  )
  expect(html.match(/>Yes → Continue</g)).toHaveLength(1)
  expect(html).toContain('data-reading-id="arm">Yes → Continue</button>')
  expect(html).toContain('aria-label="Unpin · Yes → Continue"')
  expect(html).toContain('Selected Path')
  expect(html).toContain('<p>Start over</p>')
})

it('keeps the action footer inside the sheet and preserves distinct reading notes', () => {
  const html = render(
    <NodeDetailSheet
      nodes={nodes}
      locale="en"
      history={{ entries: ['b'], index: 0 }}
      onHistoryChange={vi.fn()}
      onClose={vi.fn()}
      footer={<button>Locate</button>}
    />,
  )
  expect(html).toMatch(/role="region".*<footer><button>Locate<\/button><\/footer><\/aside>/)
  const reading = render(
    <ChapterReadingView
      {...actions}
      title="Reading"
      overview="Overview"
      nodes={[examples['choice-menu'], { ...examples['choice-option'], note: { outcome: 'Wait until tomorrow' } }]}
    />,
  )
  expect(reading).toMatch(/Save here.*2\. Wait.*Wait until tomorrow/)
})

it('exposes January 7–30 with a current date and omits concealed motifs', () => {
  const html = render(<DateRail day={17} locale="en" onDayChange={vi.fn()} />)
  expect(html.match(/<option /g)).toHaveLength(24)
  expect(html.match(/aria-current="date"/g)).toHaveLength(1)
  expect(html).toMatch(/Jan 7.*Jan 30/)
  expect(render(<RouteMark name={null} motif="leaf" />)).toBe('')
})

it('keeps metadata separate from history and shows witness and recovery in supplied order', () => {
  const slot = { slot: '03', date: 'Jan 17', candidates: ['Morning', 'Afternoon'] }
  const card = render(<SlotMetadataReviewCard slot={slot} locale="en" />)
  expect(card).toMatch(/03.*Jan 17.*Morning.*Afternoon/)
  expect(card).not.toMatch(/button|input|select/)
  const html = render(
    <CompanionPanel
      {...actions}
      goal="a"
      goals={options}
      constraints={[{ id: 'history', label: 'Cleared', value: 'unknown', onChange: vi.fn() }]}
      onGoalChange={vi.fn()}
      spoilers={false}
      onSpoilersChange={vi.fn()}
      witness={options}
      rollback={{ checkpoint: { id: 'day', label: 'Start' }, steps: options }}
    />,
  )
  expect(html).toMatch(/Cleared.*unknown.*selected.*value="0".*value="1"/)
  expect(html).toMatch(/Shortest path.*Wait.*Resume from checkpoint.*Start.*Wait/)
})
