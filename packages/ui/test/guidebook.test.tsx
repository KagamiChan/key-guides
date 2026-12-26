import type { ReactNode } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { filterTimeline, timelineDate } from '../src/guidebook'
import {
  AboutVerificationPage,
  AchievementsView,
  BuyEditionsPage,
  FlowchartNodeCard,
  HelpLegendDialog,
  IntroGuidePage,
  NodeDetailSheet,
  SavePointsDialog,
  SiteShell,
  StaffPage,
  ThemeHead,
  TimelinePage,
  airTheme,
  kanonTheme,
  messages,
  SearchFilters,
  type AchievementsViewProps,
  type EditorialPageProps,
  type GuideNode,
  type SavePointsDialogProps,
} from '../src'

// Render the open dialog inline in the node environment. Keep Radix title and trigger wiring.
vi.mock('@radix-ui/react-dialog', async (importOriginal) => {
  const dialog = await importOriginal<typeof import('@radix-ui/react-dialog')>()
  return {
    ...dialog,
    Root: ({ children }: { children: ReactNode }) => <dialog.Root defaultOpen>{children}</dialog.Root>,
    Portal: ({ children }: { children: ReactNode }) => children,
  }
})

const title: [string, string, string] = ['车站', 'Station', '駅']
const menu = 'seen001+33'
const point: SavePointsDialogProps['savePoints'][number] = {
  id: 'start',
  menu,
  chapter: 'common',
  date: ['1月7日', 'January 7', '1月7日'],
  title,
  purpose: ['先存档', 'Save first', '先にセーブ'],
  branches: [{ label: title, pick: 0, leadsTo: ['学校', 'School', '学校'] }],
}
const story: AchievementsViewProps['achievements'][number] = {
  id: 'story',
  apiKey: 'ACHIEVEMENT_001',
  hidden: false,
  marker: 1,
  exitId: menu,
  title,
  description: point.purpose,
  unlockHint: point.date,
}
const sections = [{ heading: title, body: point.purpose }]
const editorial: EditorialPageProps['editorial'] = {
  intro: sections,
  timeline: [{ date: '2001-01-07', tag: 'game', title, summary: point.purpose }],
  staff: [{ name: title, role: point.purpose }],
  editions: [{ title, summary: point.purpose, features: [point.date], url: 'https://store.steampowered.com/' }],
  about: { sections, verification: [{ label: title, value: point.date }] },
}

describe.each([airTheme, kanonTheme])('$site guidebook', (theme) => {
  it.each(['zh', 'en', 'ja'] as const)('labels masthead dialogs and explains every node in %s', (locale) => {
    const t = messages[locale]
    const column = { zh: 0, en: 1, ja: 2 }[locale]
    const dialogs = (
      <>
        <SavePointsDialog
          locale={locale}
          onLocateInChart={vi.fn()}
          chapterLabels={{ common: 'Prologue' }}
          savePoints={[point, { ...point, id: 'second' }]}
        />
        <HelpLegendDialog locale={locale} />
      </>
    )
    const html = render(
      <SiteShell theme={theme} locale={locale} brand={theme.site} onLocaleChange={vi.fn()} navigation={dialogs}>
        {null}
      </SiteShell>,
    )
    expect(html.match(/aria-haspopup="dialog" aria-expanded="true"/g)).toHaveLength(2)
    expect(html.match(/role="dialog"/g)).toHaveLength(2)
    for (const name of [t.help, t.savePoints, t.close]) expect(html).toContain(`aria-label="${name}"`)
    expect(html.match(/<h3>Prologue<\/h3>/g)).toHaveLength(1)
    for (const label of [
      point.purpose[column],
      point.branches[0]!.leadsTo[column],
      'value="1"',
      t.locate,
      t.guide,
      t.required,
      t.trap,
      t.risk,
      t.visited,
      t.savePoint,
      t.event,
      'Ctrl+K',
      'Esc',
      '<kbd>0',
      '← ↑ ↓ →',
    ]) {
      expect(html).toContain(label)
    }
    expect(html.match(/data-kind="/g)).toHaveLength(6)
  })

  it('conceals all spoiler content and counts only known IDs', () => {
    const secret: typeof title = ['秘密', 'Secret', '秘密']
    const html = render(
      <AchievementsView
        locale="en"
        completed={new Set(['story', 'stale'])}
        achievements={[
          story,
          { ...story, id: 'hidden', title: secret, description: secret, unlockHint: secret, hidden: true },
          { ...story, id: 'gallery', marker: undefined, exitId: undefined },
        ]}
        onCompletionChange={vi.fn()}
        onGoalChange={vi.fn()}
        onLocateInChart={vi.fn()}
      />,
    )
    expect(html).not.toContain('Secret')
    expect(html).toContain('Hidden achievement 2')
    expect(html).toContain('<progress aria-label="Unlocked" value="1" max="3"')
    expect(html.match(/type="checkbox"/g)).toHaveLength(3)
    const concealed = html.split('<li>')[2]!.split('</li>')[0]!
    expect(concealed).toContain('Reveal achievement')
    expect(concealed).not.toContain('type="checkbox"')
    expect(html.match(/checked=""/g)).toHaveLength(1)
    expect(html.match(/Set as goal/g)).toHaveLength(1)
    expect(html.match(/Locate in chart/g)).toHaveLength(1)
  })

  it('puts upstream actions in the sheet and keeps the chart compact', () => {
    const node: GuideNode = {
      id: menu,
      kind: 'choice-menu',
      chapter: 'Common',
      title: 'Arrival',
      options: [],
      hasSavePoint: true,
      skipCause: {
        id: menu,
        symptom: title,
        cause: point.purpose,
        refs: [
          { menu: 'seen001+12', pick: 0, label: point.date },
          { menu: 'seen001+20', label: point.date },
        ],
      },
    }
    const card = render(<FlowchartNodeCard locale="en" node={node} onSelect={vi.fn()} />)
    expect(card).toContain('aria-label="Save point"')
    expect(card).not.toContain('Save first')
    const nodes = new Map<string, GuideNode>([[menu, node]])
    for (const [id, name] of [
      ['seen001+12', 'Morning'],
      ['seen001+20', 'Evening'],
    ] as const) {
      nodes.set(id, { ...node, id, title: name, skipCause: undefined })
    }
    const sheet = render(
      <NodeDetailSheet
        nodes={nodes}
        locale="en"
        history={{ entries: [menu], index: 0 }}
        onHistoryChange={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(sheet).toContain(messages.en.whySkipped)
    expect(sheet).toContain('Save first')
    expect(sheet.match(/<button type="button" class="kg-chip"/g)).toHaveLength(2)
    expect(sheet).toContain('Morning · January 7')
    expect(sheet).toContain('Evening · January 7')
  })

  it.each(['zh', 'en', 'ja'] as const)('renders localized editorial landmarks in %s', (locale) => {
    const html = render(
      <>
        <ThemeHead theme={theme} />
        {[IntroGuidePage, TimelinePage, StaffPage, BuyEditionsPage, AboutVerificationPage].map((Page) => (
          <Page key={Page.name} locale={locale} editorial={editorial} />
        ))}
      </>,
    )
    for (const mode of [theme.light, theme.dark]) expect(html).toContain(mode.primary)
    expect(html.match(/<h1>/g)).toHaveLength(5)
    expect(html.match(/aria-pressed=/g)).toHaveLength(7)
    expect(html).toContain('<time dateTime="2001-01-07"')
    expect(html).toContain('<caption>')
    expect(html).toContain('<th scope="row">')
    expect(html).toContain('href="https://store.steampowered.com/"')
    expect(html).toContain(point.purpose[{ zh: 0, en: 1, ja: 2 }[locale]])
  })
})

it('keeps dates, menu numbers and locate actions without leaking checkpoint details', () => {
  const html = render(
    <SavePointsDialog
      locale="en"
      spoilers={false}
      onLocateInChart={vi.fn()}
      menuNumber={(id) => (id === menu ? 28 : 44)}
      savePoints={[point, { ...point, id: 'other', menu: 'seen001+44' }]}
    />,
  )
  for (const value of ['January 7 · #28', 'January 7 · #44', 'Save in the game before choosing.']) {
    expect(html).toContain(value)
  }
  expect(html.match(/Reveal outcomes/g)).toHaveLength(2)
  expect(html.match(/Locate in chart/g)).toHaveLength(2)
  expect(html.match(/Save in the game before choosing\./g)).toHaveLength(1)
  expect(html).toContain('<h4>January 7 · #28</h4>')
  for (const row of html.split('<article class="kg-checkpoint">').slice(1)) {
    const id = row.match(/aria-expanded="false" aria-controls="([^"]+)"/)![1]
    expect(row.indexOf('Reveal outcomes')).toBeLessThan(row.indexOf(`<div id="${id}" hidden`))
  }
  expect(html).not.toMatch(/Station|Save first|School/)
})

it('offers all matches only when the active category hides every result', () => {
  const counts = { all: 3, menus: 3, events: 0, endings: 0, guide: 0 }
  const props = { locale: 'en', counts, onChange: vi.fn() } as const
  expect(render(<SearchFilters {...props} category="events" />)).toContain('Show all 3')
  expect(render(<SearchFilters {...props} category="menus" />)).not.toContain('Show all')
  expect(render(<SearchFilters {...props} category="events" counts={{ ...counts, menus: 0, all: 0 }} />)).not.toContain(
    'Show all',
  )
})

it('labels linear chapters individually and moves shared story guidance above the checklist', () => {
  const caveat = 'The story marker is verified. Check Steam for the actual unlock.'
  const hint: typeof title = ['阅读', 'Read on. ' + caveat, '読む']
  const html = render(
    <AchievementsView
      locale="en"
      completed={new Set()}
      achievements={[
        { ...story, unlockHint: hint },
        { ...story, id: 'linear', exitId: 'exit', unlockHint: hint },
        { ...story, id: 'gallery', exitId: undefined, marker: undefined },
      ]}
      locateLabel={(id) => (id === 'exit' ? 'Open chapter' : undefined)}
      onCompletionChange={vi.fn()}
      onGoalChange={vi.fn()}
      onLocateInChart={vi.fn()}
    />,
  )
  expect(html.split(caveat)).toHaveLength(2)
  expect(html.indexOf(caveat)).toBeLessThan(html.indexOf('<ul'))
  expect(html.match(/Read on\./g)).toHaveLength(2)
  expect(html).toContain('January 7')
  expect(html.match(/Locate in chart/g)).toHaveLength(1)
  expect(html.match(/Open chapter/g)).toHaveLength(1)
})

it.each([
  [0, 'Station', '#44.1 · Station'],
  [1, '#44.2 · Watch her for a bit', '#44.2 · Watch her for a bit'],
  [undefined, '#44', '#44'],
  [undefined, '#44 · Morning', '#44 · Morning'],
])('shows the destination code once for skip pick %s with label %s', (pick, label, expected) => {
  const node: GuideNode = {
    id: menu,
    kind: 'choice-menu',
    chapter: 'Common',
    title: '#44 · Morning',
    options: [],
    skipCause: { id: menu, symptom: title, cause: point.purpose, refs: [{ menu, pick, label: ['车站', label, '駅'] }] },
  }
  const html = render(
    <NodeDetailSheet
      nodes={new Map([[menu, node]])}
      locale="en"
      history={{ entries: [menu], index: 0 }}
      onHistoryChange={vi.fn()}
      onClose={vi.fn()}
    />,
  )
  expect(html).toContain(`<span>${expected}</span>`)
})

it('supports a start link, category labels and edition-specific links without changing the catalog', () => {
  const manual = { ...editorial.editions[0]!, title: point.date, url: 'https://example.org/manual' }
  const html = render(
    <>
      <IntroGuidePage locale="en" editorial={editorial} footerAction={<a href="#play">Start playing</a>} />
      <TimelinePage locale="en" editorial={editorial} filterLabels={{ release: 'Digital' }} />
      <BuyEditionsPage
        locale="en"
        editorial={{ ...editorial, editions: [...editorial.editions, manual] }}
        actionLabel={(edition) => (edition.url === manual.url ? 'Open manual' : undefined)}
      />
    </>,
  )
  expect(html).toContain('</section><a href="#play">Start playing</a></article>')
  expect(html).toContain('Original PC')
  expect(html).toContain('Digital')
  expect(html).toContain('View in store')
  expect(html).toContain('href="https://example.org/manual">Open manual')
})

const source = { label: ['目录', 'Catalog', '目録'] as typeof title, url: 'https://example.org/catalog' }

it('combines old and new game tags in source order and keeps music and anime separate', () => {
  const tags = ['game', 'anime', 'console', 'media', 'release', 'steam', 'pc'] as const
  const entries = tags.map((tag) => ({ ...editorial.timeline[0]!, tag, source }))
  expect(filterTimeline(entries, 'games').map((item) => item.tag)).toEqual([
    'game',
    'console',
    'release',
    'steam',
    'pc',
  ])
  expect(filterTimeline(entries, 'pc').map((item) => item.tag)).toEqual(['game', 'pc'])
  expect(filterTimeline(entries, 'steam').map((item) => item.tag)).toEqual(['release', 'steam'])
  expect(filterTimeline(entries, 'media')).toEqual([entries[3]])
  const html = render(
    <TimelinePage
      locale="en"
      editorial={{ ...editorial, timeline: entries, timelineScope: point.date }}
      buyHref="#/en/buy"
    />,
  )
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
  expect(html).toContain('All · 7 results')
  expect(html).toContain('href="#/en/buy"')
  expect(html.match(/href="https:\/\/example.org\/catalog"/g)).toHaveLength(7)
  expect(html).toContain('Catalog')
})

it('formats civil dates at the supplied precision', () => {
  expect(timelineDate('2001', 'en')).toBe('2001')
  expect(timelineDate('2001-01', 'ja')).toBe('2001年1月')
  expect(timelineDate('2001-01-01', 'zh')).toBe('2001年1月1日')
  expect(timelineDate('2001-01-01', 'en')).toBe('January 1, 2001')
})

it('renders group navigation and scoped credit tables instead of duplicating flat credits', () => {
  const staffGroups = [
    {
      id: 'cast',
      title,
      scope: point.purpose,
      columns: [title, source.label] as [typeof title, typeof title],
      rows: [{ role: title, name: point.date, note: point.branches[0]!.leadsTo, sources: [source] }],
    },
  ]
  const html = render(<StaffPage locale="ja" editorial={{ ...editorial, staffGroups }} />)
  expect(html).not.toContain('<dl')
  expect(html).toContain('tabindex="-1">駅</h2>')
  expect(html).toContain('<p>先にセーブ</p>')
  expect(html).toContain('<caption class="kg-sr">駅</caption>')
  expect(html).toContain('<th scope="col">目録</th>')
  expect(html).toContain('<th scope="row">駅</th><td>1月7日')
  expect(html).toContain('学校')
  expect(html).toContain('href="https://example.org/catalog"')
})

it('renders edition-specific actions and a labeled matrix with aligned platform columns', () => {
  const links = [
    { label: title, url: 'https://example.org/store', kind: 'store' as const },
    { label: point.date, url: 'https://example.org/manual', kind: 'manual' as const },
  ]
  const editions = [{ ...editorial.editions[0]!, links }]
  const comparisonRows = [{ feature: source.label, steam: point.date, switch: title, legacy: point.purpose }]
  const html = render(<BuyEditionsPage locale="en" editorial={{ ...editorial, editions, comparisonRows }} />)
  expect(html).not.toContain('View in store')
  expect(html).toContain('data-kind="store" href="https://example.org/store"')
  expect(html).toContain('href="https://example.org/manual">January 7<span class="kg-sr"> · Station')
  expect(html).toContain('role="region" aria-labelledby=')
  expect(html).toContain(
    '<th scope="col">Steam</th><th scope="col">Nintendo Switch</th><th scope="col">Earlier editions</th>',
  )
  expect(html).toContain('<th scope="row">Catalog</th><td>January 7</td><td>Station</td><td>Save first</td>')
})

it('keeps local verification evidence, separate licenses, corrections and sources in the article', () => {
  const about: typeof editorial.about = {
    ...editorial.about,
    sources: [source],
    licenses: [
      { label: ['代码', 'Code', 'コード'], value: ['MIT', 'MIT', 'MIT'] },
      {
        label: ['内容', 'Content', 'コンテンツ'],
        value: ['CC', 'CC BY-NC-SA 4.0', 'CC'],
        url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
      },
    ],
    errata: { body: point.purpose, template: point.date, link: { label: title, url: 'https://example.org/errors' } },
  }
  const html = render(
    <AboutVerificationPage
      locale="en"
      editorial={{ ...editorial, about }}
      evidence={<a href="/report.json">Read report</a>}
    />,
  )
  expect(html).toContain('href="/report.json"')
  expect(html).toContain('<dt>Code</dt><dd>MIT</dd>')
  expect(html).toContain(
    '<dt>Content</dt><dd><a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0',
  )
  expect(html).toContain('<pre class="kg-template">January 7</pre>')
  expect(html).toContain('Copy correction template')
  expect(html).toContain('href="https://example.org/errors"')
  expect(html).toContain('href="https://example.org/catalog"')
})
