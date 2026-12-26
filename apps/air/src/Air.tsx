import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useRouter, useLocation } from '@tanstack/react-router'
import { storageKey as storageName, useHydratedStorage } from '@key-guides/web-kit/client'
import type { Section } from '@key-guides/web-kit/publication'
import { m, type Lang } from '@key-guides/web-kit/i18n'
import { publication, collectSections } from './publication'
import { createSearch } from './search'
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  BookText,
  Compass,
  Eye,
  EyeOff,
  GitFork,
  History as LogIcon,
  MoveRight,
} from 'lucide-react'
import { coastTheme } from './theme'
import {
  ChapterRibbon,
  FeatherMark,
  HelpLegendDialog,
  NodeDetailSheet,
  pushHistory,
  SavePointsDialog,
  SiteShell,
  SkipCauseSection,
  ResumeReading,
  type SheetHistory,
} from '@key-guides/ui'
import {
  count,
  answerId,
  answerLabel,
  applyEdit,
  manifest,
  manual,
  chapterFor,
  chapterName,
  chapterOf,
  chapters,
  initial,
  planning,
  type Planning,
  type Progress,
  menuNumber,
  savePoints,
  storageKey,
  type Chapter,
  type Edit,
} from './catalog'
import { translate } from './i18n'
import { buildNodes, causes, sourceOf } from './nodes'
import { Guide, History, type Reader } from './Guide'
import { Chart, href, Reading, type View } from './Views'
import { Achievements, isBookPage, Navigation, type Route } from './Navigation'
import { MarkdownExport } from './MarkdownExport'
import { Coast, Landscape } from './Coast'

const motifs = ['dream', 'summer', 'wing', 'dawn'] as const

function Home({ reader, resume }: { reader: Reader; resume: (id: string) => void }) {
  const { t, pin } = reader
  const bookmark = pin.id && manifest.nodeToSection[pin.id] && pin.id
  const captions = [t.people, t.summer, t.bird, t.extraText]
  return (
    <>
      <section className="front">
        <header className="sky">
          <Coast />
          <div className="wrap">
            <h1>AIR</h1>
            <h2>{t.title}</h2>
          </div>
        </header>
        <div className="wrap paper">
          <p>
            <strong>{t.order}</strong>
            {t.welcome}
          </p>
          <div className="actions">
            <a className="primary" href={href(reader, 'chart')}>
              {t.start}
              <ArrowRight size={18} />
            </a>
            {bookmark && (
              <button className="resume" onClick={() => resume(bookmark)}>
                <Bookmark size={17} />
                {t.resume}
              </button>
            )}
          </div>
          <nav>
            <a href={`/${t.locale}/guide/intro`}>
              <BookOpen size={17} />
              {t.intro}
            </a>
            <a href={href(reader, 'guide')}>
              <Compass size={17} />
              {t.guide}
            </a>
          </nav>
        </div>
      </section>
      <aside className="wrap save-note">
        <Bookmark size={17} />
        {t.saveNote}
      </aside>
      <section className="wrap index">
        <h2>{t.home}</h2>
        <div className="chapters">
          {chapters.map((ch, i) => {
            const menus = count(ch)
            return (
              <a key={ch.id} href={href(reader, menus ? 'chart' : 'read', ch.sections[0])} data-chapter={ch.id}>
                <Landscape chapter={ch.id} />
                <small>{i === 3 ? t.extra : `${t.main}  /  0${i + 1}`}</small>
                <ChapterRibbon motif={motifs[i]!} label={chapterName(ch, t)} />
                <span>{captions[i]}</span>
                <footer>
                  {menus ? `${menus} ${t.menus}` : t.reading}
                  <MoveRight size={21} />
                </footer>
              </a>
            )
          })}
        </div>
        <footer className="edition">
          <span>{t.access}</span>
          <span>AIR · Steam · {manifest.build}</span>
        </footer>
      </section>
    </>
  )
}

function Spoilers({ reader }: { reader: Reader }) {
  const { t, progress, update } = reader
  return (
    <button
      className="plain spoilers"
      title={progress.spoilers ? t.hideSpoilers : t.showSpoilers}
      aria-pressed={progress.spoilers}
      onClick={() => update({ spoilers: !progress.spoilers })}
    >
      {progress.spoilers ? <Eye size={18} /> : <EyeOff size={18} />}
      <span>{progress.spoilers ? t.hideSpoilers : t.showSpoilers}</span>
    </button>
  )
}

function Workspace({
  reader,
  view,
  section,
  focus,
  locate,
  resume,
}: {
  reader: Reader
  view: View
  section: string
  focus?: { id: string; seq: number }
  locate: (id: string) => void
  resume: (id: string) => void
}) {
  const { ch, t } = reader
  const linear = !count(ch)
  const active = linear && view === 'chart' ? 'read' : view
  const planning = active === 'guide' || active === 'progress'
  const next = active === 'guide' && reader.route?.visits.length && reader.route.recommendation?.[0]
  const chartLink = next ? href(reader, 'chart', manifest.nodeToSection[next], next) : href(reader, 'chart', section)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const media = matchMedia('(max-width: 760px)')
    const resize = () => setCompact(media.matches)
    resize()
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const route = (chapter: Chapter) =>
    href(
      reader,
      planning ? active : count(chapter) && (linear || active === 'chart') ? 'chart' : 'read',
      chapter.sections[0],
    )
  return (
    <div className="workspace" data-view={active}>
      {!compact && (
        <nav className="ribbons" aria-label={t.home}>
          {chapters.map((item, i) => (
            <a key={item.id} href={route(item)} aria-current={ch === item ? 'page' : undefined}>
              <Landscape chapter={item.id} />
              <ChapterRibbon label={chapterName(item, t)} motif={motifs[i]!} />
            </a>
          ))}
        </nav>
      )}
      <div className="tools">
        {compact && (
          <select
            aria-label={t.home}
            value={ch.id}
            onChange={(e) => {
              reader.navigate(route(chapters.find((c) => c.id === e.target.value)!))
            }}
          >
            {chapters.map((item) => (
              <option key={item.id} value={item.id}>
                {chapterName(item, t)}
              </option>
            ))}
          </select>
        )}
        {(!linear || planning) && (
          <h1 className={compact ? 'kg-sr' : undefined}>
            {chapterName(ch, t)} {ch.id === 'AIR' && <small>· {t.bird}</small>}
          </h1>
        )}
        {!planning && !(compact && active === 'chart') && ch.reading.length > 1 && (
          <select
            aria-label={t.section}
            value={section}
            onChange={(e) => {
              reader.navigate(href(reader, active, e.target.value))
            }}
          >
            {ch.reading.map((item) => (
              <option key={item.section} value={item.section}>
                {item.title[t.locale].replace(/^DREAM(?: · |編・)/, '')}
              </option>
            ))}
          </select>
        )}
        <div className="switch">
          {!linear && (
            <a title={t.chart} href={chartLink} aria-current={active === 'chart' ? 'page' : undefined}>
              <GitFork size={18} />
              <span>{t.chart}</span>
            </a>
          )}
          <a
            title={t.reading}
            href={href(reader, 'read', section)}
            aria-current={active === 'read' ? 'page' : undefined}
          >
            <BookOpen size={18} />
            <span>{t.reading}</span>
          </a>
          <a
            title={t.guide}
            href={href(reader, 'guide', section)}
            aria-current={active === 'guide' ? 'page' : undefined}
          >
            <Compass size={18} />
            <span>{t.guide}</span>
          </a>
          <a
            title={t.progress}
            href={href(reader, 'progress', section)}
            aria-current={active === 'progress' ? 'page' : undefined}
          >
            <LogIcon size={18} />
            <span>{t.progress}</span>
          </a>
        </div>
        <div className="book-tools">
          {(!linear || planning) && <Spoilers reader={reader} />}
          <SavePointsDialog
            locale={t.locale}
            savePoints={savePoints}
            spoilers={reader.progress.spoilers}
            menuNumber={menuNumber}
            onLocateInChart={locate}
          />
          <HelpLegendDialog locale={t.locale} />
          <a className="manual" href={manual.url} title={t.text(manual.label)} aria-label={t.text(manual.label)}>
            <BookText size={18} />
          </a>
        </div>
      </div>
      {!planning && <ResumeReading pin={reader.pin} nodes={reader.nodes} locale={t.locale} onResume={resume} />}
      {ch.id === 'AIR' && <History {...reader} />}
      {active === 'read' && (
        <button
          className="folio"
          onClick={() => {
            window.scrollTo(0, 0)
            document.querySelector<HTMLElement>('.tools select')?.focus({ preventScroll: true })
          }}
        >
          <Landscape chapter={ch.id} />
          <span>{ch.reading.find((item) => item.section === section)!.title[t.locale]}</span> ↑
        </button>
      )}
      {planning && !reader.route ? (
        <p role="status">{m.ui_loading({}, { locale: t.locale === 'zh' ? 'zh-CN' : t.locale })}</p>
      ) : planning ? (
        <Guide
          reader={reader}
          compact={compact}
          tab={active}
          changeChapter={(item) => {
            reader.navigate(route(item))
          }}
        />
      ) : active === 'chart' ? (
        <Chart reader={reader} compact={compact} section={section} focus={focus} key={ch.id} />
      ) : (
        <Reading reader={reader} section={section} />
      )}
      {active === 'read' && <MarkdownExport key={t.locale} t={t} />}
    </div>
  )
}

function SkipAdvice({ id, reader }: { id: string; reader: Reader }) {
  const [show, setShow] = useState(false)
  const cause = causes.get(id)
  if (!cause) return null
  return (
    <>
      <button className="kg-link" aria-expanded={show} onClick={() => setShow(!show)}>
        {show ? reader.t.hideAdvice : reader.t.whySkipped}
      </button>
      {show && (
        <SkipCauseSection skipCause={cause} nodes={reader.nodes} locale={reader.t.locale} onSelect={reader.open} />
      )}
    </>
  )
}

function Drawer({
  reader,
  history,
  setHistory,
  close,
  chooseGoal,
  goTo,
}: {
  reader: Reader
  history: SheetHistory
  setHistory: (value: SheetHistory) => void
  close: () => void
  goTo: (id: string) => void
  chooseGoal: (id: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { nodes, t } = reader
  const { cards } = reader.data
  const card = cards[history.entries[history.index]!]!
  const linear = !count(chapterOf(card))
  const next =
    card.semanticKind === 'condition-branch'
      ? card.next
      : card.semanticKind === 'event'
        ? answerId([card.owner, card.source.index])
        : undefined
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[role=region]')?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="drawer"
      data-spoilers={reader.progress.spoilers}
      onCancel={close}
      aria-label={nodes.get(card.id)!.title}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <NodeDetailSheet
        locale={t.locale}
        nodes={nodes}
        pin={reader.pin}
        history={history}
        onHistoryChange={setHistory}
        onClose={close}
        footer={
          <div className="sheet-more" key={card.id}>
            {!reader.progress.spoilers && <SkipAdvice id={card.id} reader={reader} />}
            <Spoilers reader={reader} />
            {next && (
              <button className="kg-link" onClick={() => reader.open(next)}>
                {card.semanticKind === 'event'
                  ? t.trigger + ' · ' + answerLabel([card.owner, card.source.index], t, cards)
                  : t.next + ' · ' + nodes.get(next)!.title}
              </button>
            )}
            <details>
              <summary>{t.source}</summary>
              {sourceOf(card).map((code) => (
                <code key={code}>{code}</code>
              ))}
            </details>
          </div>
        }
      />
      <div className="sheet-actions">
        <a
          className="plain"
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            goTo(card.id)
          }}
          href={linear ? href(reader, 'read', card.section) : href(reader, 'chart', card.section, card.id)}
        >
          {linear ? t.reading : t.locate}
        </a>
        {(card.semanticKind === 'event' || card.semanticKind === 'ending') && (
          <button className="primary" onClick={() => chooseGoal(card.id)}>
            {t.target}
          </button>
        )}
      </div>
    </dialog>
  )
}

const empty: Section = { cards: {}, diagram: { build: manifest.build, groups: {}, hidden: {} } }
const allSections = manifest.sections.map((item) => item.id)

declare module '@tanstack/react-router' {
  interface HistoryState {
    showSheet?: string
    achievement?: string
  }
}

function load(tools?: Planning, displayed?: Progress) {
  let raw: string | null
  try {
    raw = localStorage.getItem(storageKey)
  } catch {
    return { progress: initial, error: 'storage' as const }
  }
  if (!raw) return { progress: initial, error: null }
  if (displayed && raw === JSON.stringify(displayed)) return { progress: displayed, error: null }
  if (!tools) return null
  try {
    return { progress: tools.restore(raw), error: null }
  } catch {
    return { progress: initial, error: 'invalid' as const }
  }
}

export function Air({
  lang,
  view,
  section = 'd18',
  node,
  slice = empty,
  children,
}: {
  lang: Lang
  view: Route
  section?: string
  node?: string
  slice?: Section
  children?: ReactNode
}) {
  const t = translate(lang)
  const locale = t.locale
  const ch = chapters.find((item) => item.sections.includes(section))!
  const router = useRouter()
  const location = useLocation()
  const [seq, setSeq] = useState(0)
  const focus = useMemo(
    () => (node && manifest.nodeToSection[node] === section ? { id: node, seq } : undefined),
    [node, section, seq],
  )
  const [full, setFull] = useState<Section>()
  const [tools, setTools] = useState<Planning>()
  const [failure, setFailure] = useState<Error>()
  const [history, setHistory] = useState<SheetHistory>()
  const [stale, setStale] = useState(false)
  const [achievement, setAchievement] = useState<string>()
  const [{ progress, error }, setData] = useState<{ progress: Progress; error: 'invalid' | 'storage' | null }>({
    progress: initial,
    error: null,
  })
  const storedPin = useHydratedStorage<string | null>({
    key: storageName('air', 'reading-pin'),
    initial: null,
    decode: (value) => value,
    encode: (value) => value,
  })
  const pin = { id: storedPin.value, set: (id: string | null) => storedPin.update(() => id), failed: !!storedPin.error }
  const data = full ?? slice
  const companion = view === 'guide' || view === 'progress'
  const readProgress = !!full || (!isBookPage(view) && view !== 'home') || view === 'achievements'
  useEffect(() => {
    if (!readProgress) return
    function sync() {
      const saved = load(tools)
      if (saved) setData(saved)
      if ((!saved || companion) && !tools)
        void publication
          .planner()
          .then((graph) => setTools(planning(graph)))
          .catch(setFailure)
    }
    function changed(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) sync()
    }
    sync()
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [readProgress, tools, companion])
  const pending = useRef<Promise<Section> | null>(null)
  function expand() {
    return (pending.current ??= collectSections(allSections).then((result) => {
      setFull(result)
      return result
    }))
  }
  useEffect(() => {
    if (
      companion ||
      tools ||
      (pin.id && manifest.nodeToSection[pin.id] && !slice.cards[pin.id] && view !== 'home' && !isBookPage(view))
    )
      void expand().catch(setFailure)
  }, [companion, tools, pin.id, slice, view])
  useLayoutEffect(() => {
    const { showSheet, achievement } = location.state
    setAchievement(achievement)
    setHistory(showSheet && showSheet === node ? { entries: [showSheet], index: 0 } : undefined)
    // Recenter once the sheet and the complete chart share the available viewport.
    if (showSheet) void expand().then(() => setSeq((n) => n + 1), setFailure)
  }, [location, node])
  useLayoutEffect(() => {
    if (view !== 'read' || !focus) return
    const link = document.querySelector<HTMLElement>(`[data-reading-id="${CSS.escape(focus.id)}"]`)
    link?.focus({ preventScroll: true })
    link?.scrollIntoView({ block: 'center' })
  }, [view, focus])
  const route = useMemo(() => full && tools?.routePlan(ch, progress), [ch, progress, tools, full])
  const nodes = useMemo(() => buildNodes(data.cards, t, progress, route, tools), [data, t, progress, route, tools])
  if (failure) throw failure

  function update(edit: Edit) {
    if ('goal' in edit) setAchievement(undefined)
    const saved = load(tools, progress)
    if (!saved) {
      void publication
        .planner()
        .then((graph) => setTools(planning(graph)))
        .catch(setFailure)
      setStale(true)
      return false
    }
    if (saved.error === 'invalid' && error !== 'invalid') {
      setData(saved)
      return false
    }
    const localOnly = saved.error === 'storage' || error === 'storage'
    const latest = localOnly ? progress : saved.progress
    const next = applyEdit(latest, progress, edit)
    setStale(!next)
    if (!next) {
      setData(saved)
      return false
    }
    if (!localOnly) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
        setData({ progress: next, error: null })
        return true
      } catch {
        // Keep the unsaved edits visible and withhold the recording receipt.
      }
    }
    setData({ progress: next, error: 'storage' })
    return false
  }
  function open(id: string) {
    void expand().catch(setFailure)
    setHistory((previous) => (previous ? pushHistory(previous, id) : { entries: [id], index: 0 }))
  }
  function navigate(url: string, state: { showSheet?: string; achievement?: string } = {}) {
    if (url === window.location.pathname + window.location.search) {
      setSeq((n) => n + 1)
      setHistory(undefined)
      if (state.showSheet) open(state.showSheet)
    } else void router.navigate({ href: url, state })
    window.scrollTo(0, 0)
  }
  async function search() {
    const [index] = await Promise.all([publication.search(), expand()])
    return createSearch(index)
  }
  const reader: Reader = {
    ch,
    t,
    progress,
    route,
    nodes,
    open,
    update,
    achievement,
    pin,
    planning: tools,
    data,
    search,
    navigate,
    expand: () => {
      void expand().catch(setFailure)
    },
  }
  function resume(id: string) {
    navigate(href(reader, 'read', manifest.nodeToSection[id], id))
  }
  function chooseGoal(id: string) {
    const chapter = tools?.goalOptions(ch).some((g) => g.id === id) ? ch : chapterFor(id)
    update({ chapter: chapter.id, goal: id })
    setHistory(undefined)
    navigate(href(reader, 'guide', chapter.sections[0]), view === 'achievements' ? { achievement: id } : {})
  }
  function goTo(id: string, show = false) {
    const destination = count(chapterFor(id)) ? 'chart' : 'read'
    navigate(href(reader, destination, manifest.nodeToSection[id], id), show ? { showSheet: id } : {})
  }
  const locate = (id: string) => goTo(id, true)
  return (
    <div
      data-hydrated={storedPin.hydrated}
      onClick={(event) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        const anchor = event.target instanceof Element && event.target.closest('a')
        if (
          anchor &&
          anchor.pathname.startsWith('/' + locale + '/') &&
          !anchor.hash &&
          anchor.origin === window.location.origin
        ) {
          event.preventDefault()
          navigate(anchor.pathname + anchor.search)
        }
      }}
    >
      <SiteShell
        locale={locale}
        theme={coastTheme}
        onLocaleChange={(next) => navigate(location.pathname.replace(/^\/[^/]+/, '/' + next) + location.searchStr)}
        brand={
          <a className="logo" href={'/' + locale + '/'}>
            <FeatherMark /> AIR
          </a>
        }
        navigation={<Navigation reader={reader} view={view} section={section} />}
      >
        {stale && (
          <p role="alert" className="kg-check notice">
            {t.stale}
          </p>
        )}
        {error && (
          <p role="alert" className="kg-check notice">
            {t[error]}
          </p>
        )}
        {view === 'home' ? (
          <Home reader={reader} resume={resume} />
        ) : view === 'achievements' ? (
          <Achievements reader={reader} node={node} locate={locate} chooseGoal={chooseGoal} />
        ) : isBookPage(view) ? (
          children
        ) : (
          <Workspace reader={reader} view={view} section={section} focus={focus} locate={locate} resume={resume} />
        )}
        {history && full && (
          <Drawer
            reader={reader}
            history={history}
            setHistory={setHistory}
            goTo={goTo}
            chooseGoal={chooseGoal}
            close={() => setHistory(undefined)}
          />
        )}
      </SiteShell>
    </div>
  )
}
