import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Bookmark,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  GitFork,
  Map,
  Route,
  Eye,
  EyeOff,
  X,
} from 'lucide-react'
import {
  AchievementsView,
  ChapterReadingView,
  DateRail,
  HelpLegendDialog,
  messages,
  NodeDetailSheet,
  pushHistory,
  RouteMark,
  SavePointsDialog,
  SiteShell,
  TaiyakiMark,
  useReadingPin,
  type GuideNode,
  type Locale,
  type ReadingPin,
  type SheetHistory,
} from '@key-guides/ui'
import { opportunities } from '@key-guides/planner'
import { dayOf, indexGuide, resolveAlias, type Data, type Guide, type Menu } from './catalog'
import { Chart } from './chart'
import { Companion, gateStatus } from './guide'
import { basis, buildNodes, scoreBadge } from './nodes'
import { articles, MarkdownExport, pageLabel, PageLinks, pageRoute, roadmapLabels, type Page } from './pages'
import { analyze, fresh, mergeProgress, restore, retryHints, retrySources, storageKey, type Change } from './progress'
import { Search } from './search'
import { dateLabel, languages, name, positions, routes, translate } from './words'
import { Town } from './town'
import { kanonTheme } from './theme'
import './style.css'

const params = new URLSearchParams(location.search)
const initialPage = pageRoute(location.hash)
const initialLocale =
  initialPage?.locale ??
  languages.find((lang) => lang === params.get('lang')) ??
  languages.find((lang) => navigator.language.startsWith(lang)) ??
  'en'
const root = createRoot(document.getElementById('root')!)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Offline access unavailable', error))
}
root.render(<p role="status">{translate(initialLocale)('正在加载攻略…', 'Loading guide…', '攻略を読み込み中…')}</p>)
fetch(new URL('../out/kanon.json', import.meta.url))
  .then((r) => r.json())
  .then((data: Data) => root.render(<App guide={indexGuide(data)} />))
  .catch(() =>
    root.render(
      <button className="action" onClick={() => location.reload()}>
        {translate(initialLocale)('加载失败，点击重试', 'Could not load. Try again', '読み込み失敗。再試行')}
      </button>,
    ),
  )

function readProgress(g: Guide) {
  try {
    const raw = localStorage.getItem(storageKey)
    return { progress: raw ? restore(g, raw) : fresh(g), failed: false }
  } catch {
    return { progress: fresh(g), failed: true }
  }
}
function App({ guide: g }: { guide: Guide }) {
  const [locale, setLocale] = useState<Locale>(initialLocale)
  const [page, setPage] = useState<Page>(initialPage?.page ?? 'guide')
  const [tab, setTab] = useState<'routes' | 'guide' | 'progress'>('routes')
  const [day, setDay] = useState(() => (g.byDay.has(Number(params.get('day'))) ? Number(params.get('day')) : 7))
  const [route, setRoute] = useState(() => Object.keys(routes).find((id) => id === params.get('route')) ?? '')
  const [reading, setReading] = useState(location.hash === '#read')
  const [sheet, setSheet] = useState<SheetHistory>()
  const [expanded, setExpanded] = useState(false)
  const [focusId, setFocusId] = useState<string>()
  const preview = useRef<{ day: number; route: string; reading: boolean; tab: typeof tab; focusId?: string } | null>(
    null,
  )
  const locateSequence = useRef(0)
  const [locateRequest, setLocateRequest] = useState<{ id: string; seq: number }>()
  const pin = useReadingPin('key-guide.kanon.reading-pin.v1')
  const [{ progress, failed }, save] = useState(() => readProgress(g))
  const [conflict, setConflict] = useState(false)
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) save(readProgress(g))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [g])
  const t = translate(locale)
  const m = messages[locale]
  const l = positions[locale]
  const analysis = useMemo(() => analyze(g, progress), [g, progress])
  const warnings = useMemo(() => opportunities(g.planner), [g])
  const nodes = useMemo(
    () => buildNodes(g, locale, progress, analysis, warnings),
    [g, locale, progress, analysis, warnings],
  )
  const ids = useMemo(
    () => (route ? new Set(g.all.filter((c) => c.section === route).map((c) => c.id)) : g.byDay.get(day)!),
    [g, day, route],
  )
  const cards = g.all.filter((c) => ids.has(c.id))
  const current = sheet?.entries[sheet.index]
  const detail = current && g.cards[current]
  const common = g.details.events.sections.common!.entries[0]!
  function recovery() {
    const exact = retryHints(g, analysis.run, common)
    const sources = retrySources(g, common)
    return (
      <section className="recovery" key={String(progress.spoilers)}>
        <h2>
          {exact.length
            ? t('本轮回档建议', 'Retry this run', '今回の戻り先')
            : t('在哪里结束的？', 'Where did the run end?', 'どこで終わった？')}
        </h2>
        {sources.map(({ source, menu, cases }) => {
          const hints = exact.length ? cases.filter((item) => exact.includes(item)) : cases
          if (!hints.length) return null
          const node = nodes.get(menu)!
          return (
            <details key={source} open={progress.spoilers}>
              <summary>
                {node.chapter} · {node.title}
                {source !== menu && ' · ' + m.condition}
                {!progress.spoilers && (
                  <small>{t('展开查看剧透', 'Reveal advice with spoilers', 'ネタバレを表示')}</small>
                )}
              </summary>
              {hints.map(({ hint, when, steps }, i) => (
                <div key={i}>
                  {when && !exact.length && (
                    <strong>
                      {t('若', 'If', '条件')} {basis(when, g, t)}
                    </strong>
                  )}
                  <p>{hint[l]}</p>
                  {steps.map(([site, pick]) => (
                    <button className="kg-link" key={site} onClick={() => open(site)}>
                      #{(g.cards[site] as Menu).number}.{pick + 1} · {nodes.get(site + '/' + pick)!.title}
                    </button>
                  ))}
                </div>
              ))}
            </details>
          )
        })}
      </section>
    )
  }
  function chartId(id: string) {
    const card = g.cards[id]!
    return card.semanticKind === 'event' ? card.owner + '/' + card.source.index : id
  }
  const inspected = current && chartId(current)
  const section = g.details.events.sections[route || 'jan' + day]
  const heading = route ? section!.title[l] : dateLabel(day, locale)
  const title = page === 'guide' ? heading : pageLabel(page, locale)
  const count = cards.filter((c) => c.semanticKind === 'choice-menu').length
  const summary =
    section?.summary[l] ?? [...new Set(cards.map((c) => g.details.events.sections[c.section]!.title[l]))].join(' · ')
  const saveHint = summary.split(/(?<=[.。])\s*/).find((part) => /save |存档|分档|留档|セーブ/i.test(part))
  const firstRun = !route && day === 7 && !progress.goal && !progress.visits.length && tab === 'routes'
  const setGoal = (goal: string, achievementGoal?: string) => {
    returnToGuide()
    update({ goal, achievementGoal })
    setTab('guide')
    close()
  }
  function update(change: Change, onCommit?: (saved: boolean) => void) {
    // Keep controlled inputs responsive while waiting for the cross-tab lock.
    const pending = mergeProgress(progress, progress, change).progress
    if (!change.visits) save({ progress: pending, failed })
    else {
      setFocusId(undefined)
      setLocateRequest(undefined)
    }
    let committed = false
    function commit() {
      if (committed) return
      committed = true
      window.removeEventListener('pagehide', commit)
      try {
        const latest = readProgress(g)
        const next = mergeProgress(latest.failed ? progress : latest.progress, progress, change)
        setConflict(next.conflict)
        if (!latest.failed && !next.conflict) localStorage.setItem(storageKey, JSON.stringify(next.progress))
        save({ progress: next.progress, failed: latest.failed })
        onCommit?.(!latest.failed && !next.conflict)
      } catch {
        save({ progress: pending, failed: true })
        onCommit?.(false)
      }
    }
    if (!navigator.locks) return commit()
    // A reload can discard a queued lock request. Flush that edit once before leaving.
    window.addEventListener('pagehide', commit)
    void navigator.locks.request(storageKey, commit).catch(commit)
  }
  function setHash(value: string) {
    history.replaceState(null, '', location.pathname + location.search + (value ? '#' + value : ''))
  }
  function changeLocale(next: Locale) {
    const target = pageRoute(location.hash)
    if (target) setHash(`/${next}/${target.page}`)
    setLocale(next)
  }
  function returnToGuide() {
    if (page === 'guide') return
    history.pushState(null, '', '#/' + locale + '/guide')
    setPage('guide')
  }
  function dismiss() {
    const origin = preview.current
    close()
    if (!origin) return
    setDay(origin.day)
    setRoute(origin.route)
    setReading(origin.reading)
    setTab(origin.tab)
    setFocusId(origin.focusId)
    setHash(origin.reading ? 'read' : '')
  }
  function close() {
    preview.current = null
    setSheet(undefined)
    setExpanded(false)
    setHash(reading ? 'read' : '')
  }
  function navigate(value: number | string) {
    close()
    setFocusId(undefined)
    setLocateRequest(undefined)
    setRoute(typeof value === 'string' ? value : '')
    if (typeof value === 'number') setDay(value)
  }
  function open(id: string) {
    setLocateRequest(undefined)
    setSheet((prev) => (prev ? pushHistory(prev, id) : { entries: [id], index: 0 }))
  }
  function selectSection(id: string) {
    const date = dayOf(g, id)
    if (!ids.has(id)) {
      setRoute(date ? '' : g.cards[id]!.section)
      if (date) setDay(date)
    }
  }
  function resume(id: string) {
    close()
    selectSection(id)
    setFocusId(chartId(id))
    setLocateRequest(undefined)
    setReading(true)
    setTab('routes')
    setHash('read')
  }
  function locate(id: string) {
    selectSection(id)
    setReading(false)
    setFocusId(chartId(id))
  }
  function showInChart(id: string) {
    returnToGuide()
    close()
    locate(id)
    setLocateRequest({ id: chartId(id), seq: ++locateSequence.current })
    setTab('routes')
    setHash('')
  }
  function inspectInChart(id: string) {
    returnToGuide()
    setTab('routes')
    locate(id)
    open(id)
  }
  const deepLink = useEffectEvent(() => {
    preview.current = null
    const target = pageRoute(location.hash)
    if (target) {
      setLocale(target.locale)
      setPage(target.page)
      setSheet(undefined)
      setExpanded(false)
      return
    }
    const id = resolveAlias(g, location.hash)
    if (id || !location.hash || location.hash === '#read') {
      setPage('guide')
      setReading(location.hash === '#read')
      if (id) {
        setTab('routes')
        locate(id)
        open(id)
      } else setSheet(undefined)
    }
  })
  useEffect(() => {
    deepLink()
    window.addEventListener('hashchange', deepLink)
    return () => window.removeEventListener('hashchange', deepLink)
  }, [])
  const locateCurrent = useEffectEvent(locate)
  useLayoutEffect(() => {
    if (current && !reading && tab === 'routes' && !ids.has(current)) locateCurrent(current)
  }, [current, reading, tab, ids])
  useEffect(() => {
    if (!current) return
    const card = g.cards[current]!
    setHash(card.semanticKind === 'choice-menu' ? String(card.number) : current)
  }, [current, g.cards])
  useEffect(() => {
    document.documentElement.lang = locale
    document.title = title + ' · Kanon ' + translate(locale)('攻略', 'Walkthrough', '攻略')
    params.set('lang', locale)
    params.set('day', String(day))
    if (route) params.set('route', route)
    else params.delete('route')
    history.replaceState(null, '', '?' + params + location.hash)
  }, [locale, title, day, route])
  const spoilerToggle = (
    <label className="spoiler-toggle" title={progress.spoilers ? m.hideSpoilers : m.showSpoilers}>
      <input type="checkbox" checked={progress.spoilers} onChange={(e) => update({ spoilers: e.target.checked })} />
      {progress.spoilers ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
      <span>{progress.spoilers ? m.hideSpoilers : m.showSpoilers}</span>
    </label>
  )
  const tabs = [
    ['routes', Map, t('路线', 'Routes', 'ルート')],
    ['guide', Route, m.guide],
    ['progress', ClipboardCheck, t('我的进度', 'My progress', '進行状況')],
  ] as const
  const shell = (content: ReactNode) => (
    <SiteShell
      locale={locale}
      theme={kanonTheme}
      onLocaleChange={changeLocale}
      brand={
        <>
          <TaiyakiMark />
          <strong>Kanon</strong>
          <span>{t('Steam 攻略', 'Steam guide', 'Steam 攻略')}</span>
        </>
      }
      navigation={
        <>
          <PageLinks page={page} locale={locale} />
          <Search
            ids={ids}
            guide={g}
            nodes={nodes}
            locale={locale}
            spoilers={progress.spoilers}
            open={(id) => {
              if (page === 'guide') preview.current ??= { day, route, reading, tab, focusId }
              inspectInChart(id)
            }}
          />
        </>
      }
    >
      {content}
    </SiteShell>
  )
  const storageWarning = conflict ? (
    <p className="kg-trap" role="alert">
      {t(
        '另一标签页更新了本轮记录，请核对后重试。',
        'Another tab changed this run. Review the latest answers and try again.',
        '別のタブで回答が変わりました。最新の記録を確認して再度お試しください。',
      )}
    </p>
  ) : (
    failed && (
      <p className="kg-trap" role="alert">
        {t(
          '本地记录无法读取或保存。',
          'Local progress could not be loaded or saved.',
          '記録の読み書きに失敗しました。',
        )}
      </p>
    )
  )
  if (page === 'achievements') {
    const completed = new Set(progress.achievements)
    return shell(
      <div className="book" key={page}>
        {storageWarning}
        <AchievementsView
          locale={locale}
          achievements={g.achievements}
          completed={completed}
          onCompletionChange={(id, checked) => update({ check: { list: 'achievements', id, checked } })}
          onLocateInChart={showInChart}
          onGoalChange={(goal) => setGoal(goal, g.achievements.find((item) => item.exitId === goal)!.id)}
        />
      </div>,
    )
  }
  if (page !== 'guide') {
    const Article = articles[page]
    return shell(
      <div className="book" key={page}>
        <Article locale={locale} editorial={g.editorial} guide={g} />
      </div>,
    )
  }
  return shell(
    <>
      <div className="guide-tools">
        {tabs.map(([id, Icon, label]) => (
          <button
            key={id}
            data-tab={id}
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id)
              close()
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
        {spoilerToggle}
        <SavePointsDialog
          locale={locale}
          savePoints={g.savePoints}
          spoilers={progress.spoilers}
          menuNumber={(id) => (g.cards[id] as Menu).number}
          chapterLabels={roadmapLabels(g, locale)}
          onLocateInChart={inspectInChart}
        />
        <HelpLegendDialog locale={locale} />
      </div>
      <header className="chapter">
        <Town day={day} />
        <nav className="pickers" aria-label={t('日期与路线', 'Dates and routes', '日付とルート')}>
          <label>
            {!route && <span className="lamp" aria-hidden />}
            <select aria-label={m.date} value={route ? '' : day} onChange={(e) => navigate(Number(e.target.value))}>
              <option value="" disabled>
                {m.date}
              </option>
              {[...g.byDay.keys()].map((d) => (
                <option key={d} value={d}>
                  {dateLabel(d, locale)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <select aria-label={tabs[0][2]} value={route} onChange={(e) => navigate(e.target.value || day)}>
              <option value="">{tabs[0][2]}</option>
              {Object.keys(routes).map((id) => (
                <option key={id} value={id}>
                  {name(id, locale)}
                </option>
              ))}
            </select>
          </label>
        </nav>
        <div className="kg-row chapter-title">
          {!route && (
            <button disabled={day === 7} aria-label={m.back} onClick={() => navigate(day - 1)}>
              <ChevronLeft />
            </button>
          )}
          <h1>{route ? <RouteMark motif={routes[route as keyof typeof routes][0]} name={heading} /> : heading}</h1>
          {!route && (
            <button disabled={day === 30} aria-label={m.next} onClick={() => navigate(day + 1)}>
              <ChevronRight />
            </button>
          )}
          {count > 0 && (
            <span className="count">
              {count} {t('个选择', count === 1 ? 'menu' : 'menus', '問')}
            </span>
          )}
        </div>
        <div className="modes">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              aria-pressed={reading === value}
              onClick={() => {
                setLocateRequest(undefined)
                setReading(value)
                setHash(value ? 'read' : '')
                setSheet(undefined)
              }}
            >
              {value ? <BookOpen /> : <GitFork />}
              <span>{value ? m.reading : m.chart}</span>
            </button>
          ))}
        </div>
      </header>
      <aside className="side" data-tab={tab}>
        {tab === 'routes' ? (
          <>
            <div className="browse">
              <div className="dates">
                <h2>
                  <CalendarDays />
                  {t('一月', 'January', '1月')}
                </h2>
                <DateRail locale={locale} day={route ? 0 : day} onDayChange={navigate} />
              </div>
              <div className="routes">
                <h2>
                  <GitFork />
                  {t('路线', 'Routes', 'ルート')}
                </h2>
                <nav aria-label={tabs[0][2]}>
                  {Object.entries(routes).map(([id, [motif]]) => (
                    <button
                      key={id}
                      data-route={id}
                      aria-pressed={route === id}
                      onClick={() => navigate(route === id ? day : id)}
                    >
                      <RouteMark motif={motif} name={name(id, locale)} />
                    </button>
                  ))}
                </nav>
              </div>
            </div>
          </>
        ) : (
          <>
            {storageWarning}
            <Companion
              guide={g}
              {...{ locale, nodes, progress, analysis, update, open, setGoal }}
              browse={(date) => {
                navigate(date)
                setTab('routes')
              }}
              progressTab={tab === 'progress'}
            />
          </>
        )}
      </aside>
      <div className="workspace">
        {tab === 'routes' && storageWarning}
        <div className={reading ? 'reading-line' : undefined}>
          <ResumeReading guide={g} pin={pin} nodes={nodes} locale={locale} onResume={resume} />
          {reading && !pin.id && (
            <span>
              {heading} · {m.reading}
            </span>
          )}
        </div>
        {!reading && firstRun && (
          <section className="entry first-run">
            <details>
              <summary>{t('存档 #31 · 推荐顺序', 'Save at #31 · Play order', '#31 でセーブ・攻略順')}</summary>
              <p>{summary}</p>
              <strong>
                {t('推荐顺序（可选）', 'Suggested order (optional)', 'おすすめの順番（任意）')}
                {' · '}
                {['makoto', 'shiori', 'mai', 'sayuri', 'nayuki', 'ayu'].map((id) => name(id, locale)).join(' → ')}
              </strong>
              <p>
                {t(
                  '从水濑家的恶作剧读起，1月11日选笔记本 #31 前存档。佐祐理 #118 需先看舞的好结局。名雪通关只解锁真琴线的额外选择 #85。',
                  'Start with the Minase household pranks. Save before the notebook (#31) on Jan 11. Sayuri (#118) requires Mai’s good ending. Clearing Nayuki adds only #85 on Makoto’s route.',
                  '水瀬家のいたずらから読み始め、1月11日のノートの選択 #31 の前にセーブしましょう。佐祐理の #118 には舞のグッドエンドが必要です。名雪クリアで増えるのは真琴ルートの #85 だけです。',
                )}
              </p>
            </details>
            <button className="action" onClick={() => setGoal('seen236+346060')}>
              {t('规划真琴线', 'Plan Makoto’s route', '真琴ルートを計画')}
            </button>
          </section>
        )}
        {route === 'sayuri' && (
          <section className="entry">
            <p>
              {progress.mai === 1
                ? t(
                    '1月26日 #118 前分档，问佐祐理为何还用敬语。',
                    'On Jan 26, save before #118 and ask why Sayuri still speaks so formally.',
                    '1月26日の #118 でセーブし、佐祐理に敬語を使う理由を尋ねましょう。',
                  )
                : t(
                    '先通关舞线，在 #118 前分档。',
                    'Clear Mai first. Save separately before #118.',
                    '舞クリア後、#118 の前に別セーブを残そう。',
                  )}{' '}
              {name('mai', locale)} · {gateStatus(progress.mai, locale)}
            </p>
            <button
              className="action"
              onClick={() => {
                const id = g.aliases.get('#118')!
                locate(id)
                open(id)
              }}
            >
              {t('打开 1月26日', 'Open Jan 26', '1月26日を開く')} · #118
            </button>
            <button className="action" onClick={() => setGoal(section!.entries[0]!)}>
              {t('设为目标', 'Set goal', '目標に設定')}
            </button>
          </section>
        )}
        {reading && (
          <div className="reader" key={heading}>
            <ChapterReadingView
              pin={pin}
              locale={locale}
              onSelect={open}
              onLocateInChart={showInChart}
              nodes={cards.map((c) => {
                const node = nodes.get(c.id)!
                // The next check has its own article with the full predicate.
                if (
                  node.kind === 'condition-branch' &&
                  c.semanticKind === 'condition-branch' &&
                  ids.has(c.next) &&
                  nodes.get(c.next)?.kind === 'condition'
                ) {
                  return { ...node, result: m.condition }
                }
                return node
              })}
              title={heading}
              overview={route === 'common' ? recovery() : route !== 'sayuri' && <p>{summary}</p>}
              navigation={<MarkdownExport key={locale} guide={g} locale={locale} />}
            />
          </div>
        )}
        {!reading && route === 'common' && recovery()}
        {!reading && !firstRun && route !== 'common' && route !== 'sayuri' && (
          <details className="intro" key={heading}>
            <summary>{saveHint ?? t('章节提示', 'Chapter tips', '攻略のヒント')}</summary>
            <p>{saveHint ? summary.replace(saveHint, '').trim() : summary}</p>
          </details>
        )}
        <Chart
          hidden={reading || tab === 'guide'}
          inspectedId={inspected}
          section={route || day}
          locateRequest={locateRequest}
          guide={g}
          {...{ locale, nodes, ids, analysis, progress }}
          currentId={
            focusId ?? (analysis.sites.length === 1 && ids.has(analysis.sites[0]!) ? analysis.sites[0] : undefined)
          }
          onSelect={(id) => {
            setFocusId(id)
            open(id)
          }}
        />
      </div>
      {sheet && detail && (
        <div className="details" data-expanded={expanded}>
          <NodeDetailSheet
            pin={pin}
            locale={locale}
            history={sheet}
            nodes={nodes}
            onHistoryChange={setSheet}
            onClose={dismiss}
            footer={
              <div className="sheet-actions">
                <DetailExtras guide={g} id={detail.id} locale={locale}>
                  {detail.id === common && recovery()}
                </DetailExtras>
                {spoilerToggle}
                <button className="expand action" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  {expanded ? t('收起', 'Collapse', '縮小') : t('展开', 'Expand', '拡大')}
                </button>
                {detail.semanticKind === 'condition-branch' && (
                  <button className="action" onClick={() => open(detail.next)}>
                    {m.next} →
                  </button>
                )}
                {(detail.semanticKind === 'ending' || detail.semanticKind === 'event') && (
                  <button className="action" onClick={() => setGoal(detail.id)}>
                    {t('设为目标', 'Set goal', '目標に設定')}
                  </button>
                )}
                <button className="locate action" onClick={() => showInChart(detail.id)}>
                  {m.locate}
                </button>
              </div>
            }
          />
        </div>
      )}
    </>,
  )
}

function ResumeReading({
  guide,
  pin,
  nodes,
  locale,
  onResume,
}: {
  guide: Guide
  pin: ReadingPin
  nodes: ReadonlyMap<string, GuideNode>
  locale: Locale
  onResume: (id: string) => void
}) {
  const t = translate(locale)
  const [target, setTarget] = useState<{ id: string }>()
  useLayoutEffect(() => {
    if (!target) return
    const link = document.querySelector<HTMLElement>(`[data-reading-id="${CSS.escape(target.id)}"]`)
    link?.focus({ preventScroll: true })
    link?.scrollIntoView({ block: 'center' })
  }, [target])
  const node = pin.id ? nodes.get(pin.id) : undefined
  const clear = t('清除书签', 'Clear pin', 'しおりを削除')
  const resume = t('继续阅读', 'Resume reading', '続きから読む')
  const option = node?.kind === 'choice-option' ? node : undefined
  const card = node && guide.cards[option?.menu.id ?? node.id]
  let heading = resume
  let text = node && node.title + ' · ' + node.chapter
  let label = text
  if (card?.semanticKind === 'choice-menu') {
    const day = Number(card.date.slice(3))
    const date = locale === 'en' ? 'Jan ' + day : dateLabel(day, locale)
    const address = '#' + card.number + (option ? '.' + (option.index + 1) : '')
    heading = [t('继续阅读', 'Resume', '続きから読む'), date, address].join(' · ')
    text = option?.title ?? card.title[locale]
    label = [node?.chapter, address, option?.title, card.title[locale]].filter(Boolean).join(' · ')
  }
  return (
    <>
      {node && (
        <div className="kg-resume">
          <button
            type="button"
            aria-label={resume + ' · ' + label}
            onClick={() => {
              onResume(node.id)
              setTarget({ id: node.id })
            }}
          >
            <Bookmark aria-hidden size={17} fill="currentColor" />
            <strong>{heading}</strong>
            <span>{text}</span>
          </button>
          <button type="button" title={clear} aria-label={clear} onClick={() => pin.set(null)}>
            <X aria-hidden size={18} />
          </button>
        </div>
      )}
      {pin.failed && (
        <p role="alert">
          {t('书签更改仅在本页有效。', 'Pin changes last until reload.', 'しおりの変更は再読み込みまで有効です。')}
        </p>
      )}
    </>
  )
}

// Keep the shared sheet's keyboard boundary and scroll area for Kanon-only evidence.
function DetailExtras({
  guide,
  id,
  locale,
  children,
}: {
  guide: Guide
  id: string
  locale: Locale
  children: ReactNode
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [article, setArticle] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    setArticle(ref.current!.closest('.kg-sheet')!.querySelector('.kg-detail'))
  }, [])
  const card = guide.cards[id]!
  const gain = scoreBadge(card, locale)
  const t = translate(locale)
  const predicate = card.semanticKind === 'condition' ? JSON.stringify(card.basis) : ''
  const hasScore = predicate.includes('"score"')
  return (
    <span ref={ref} hidden>
      {article &&
        gain &&
        createPortal(<span className="kg-badge score">{gain}</span>, article.querySelector(':scope > .kg-row')!)}
      {article &&
        createPortal(
          <div key={id} className="evidence">
            {children}
            <details>
              <summary tabIndex={0}>{t('技术细节', 'Technical details', '技術情報')}</summary>
              <code>
                Steam {guide.planner.build} · {id}
                {card.semanticKind === 'event' && ' · ' + card.guard}
                {predicate && ' · ' + predicate}
                {(gain || hasScore) && ' · ' + name('ayu', locale) + ' = ' + guide.planner.scoreRegister}
              </code>
            </details>
          </div>,
          article,
        )}
    </span>
  )
}
