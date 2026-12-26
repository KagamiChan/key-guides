import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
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
  useReadingPin,
  type Locale,
  type SheetHistory,
} from '@key-guides/ui'
import {
  all,
  answerId,
  answerLabel,
  applyEdit,
  cards,
  chapterName,
  chapterOf,
  chapters,
  goalOptions,
  initial,
  planner,
  menuNumber,
  restore,
  routePlan,
  savePoints,
  storageKey,
  type Chapter,
  type Edit,
} from './catalog'
import { translate } from './copy'
import { buildNodes, causes, sourceOf } from './nodes'
import { Guide, History, type Reader } from './Guide'
import { Chart, href, Reading, type View } from './Views'
import { Book, isBookPage, manual, Navigation, type Route } from './Book'
import { MarkdownExport } from './MarkdownExport'
import { Coast, Landscape } from './Coast'
import './style.css'

const motifs = ['dream', 'summer', 'wing', 'dawn'] as const
const count = (ch: Chapter) => all.filter((c) => c.semanticKind === 'choice-menu' && chapterOf(c) === ch).length

function Home({ reader, resume }: { reader: Reader; resume: (id: string) => void }) {
  const { t, pin, nodes } = reader
  const bookmark = pin.id && nodes.get(pin.id)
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
              <button className="resume" onClick={() => resume(bookmark.id)}>
                <Bookmark size={17} />
                {t.resume}
              </button>
            )}
          </div>
          <nav>
            <a href={`#/${t.locale}/intro`}>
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
          <span>AIR · Steam · {planner.build}</span>
        </footer>
      </section>
    </>
  )
}

function readLocation(seq = 0) {
  const [, lang, page, part, ...rest] = location.hash.split('/')
  const supported = (value?: string): value is Locale => value === 'en' || value === 'ja' || value === 'zh'
  const locale = supported(lang)
    ? lang
    : (navigator.languages.map((language) => language.split('-')[0]).find(supported) ?? 'zh')
  const ch = chapters.find((c) => part && c.sections.includes(part)) ?? chapters[0]!
  const section = part && ch.sections.includes(part) ? part : ch.sections[0]!
  const view: Route =
    isBookPage(page) || page === 'guide' || page === 'progress' || page === 'read' || page === 'chart' ? page : 'home'
  const id = rest.join('/')
  // A second locate on the same menu should recenter after panning.
  const focus = cards[id]?.section === section ? { id, seq } : undefined
  return { locale, ch, view, section, focus }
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
  const next = active === 'guide' && reader.route.visits.length && reader.route.recommendation?.[0]
  const chartLink = next ? href(reader, 'chart', cards[next]!.section) + '/' + next : href(reader, 'chart', section)
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 760px)').matches)
  useLayoutEffect(() => {
    const media = matchMedia('(max-width: 760px)')
    const resize = () => setCompact(media.matches)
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
              location.hash = route(chapters.find((c) => c.id === e.target.value)!)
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
              location.hash = href(reader, active, e.target.value)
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
      {planning ? (
        <Guide
          reader={reader}
          compact={compact}
          tab={active}
          changeChapter={(item) => {
            location.hash = route(item)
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
                  ? t.trigger + ' · ' + answerLabel([card.owner, card.source.index], t)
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
          href={linear ? href(reader, 'read', card.section) : href(reader, 'chart', card.section) + '/' + card.id}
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

function load() {
  let raw: string | null
  try {
    raw = localStorage.getItem(storageKey)
  } catch {
    return { progress: initial, error: 'storage' as const }
  }
  try {
    return { progress: raw ? restore(raw) : initial, error: null }
  } catch {
    return { progress: initial, error: 'invalid' as const }
  }
}

function App() {
  const [routeLocation, setLocation] = useState(() => readLocation())
  const { ch, locale, view, section, focus } = routeLocation
  const [{ progress, error }, setData] = useState(load)
  const pin = useReadingPin('key-guide.air.reading-pin.v1')
  const [history, setHistory] = useState<SheetHistory>()
  const t = useMemo(() => translate(locale), [locale])
  const route = useMemo(() => routePlan(ch, progress), [ch, progress])
  const nodes = useMemo(() => buildNodes(t, progress, route), [t, progress, route])
  const [achievement, setAchievement] = useState<string>()
  const [stale, setStale] = useState(false)
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setData(load())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    const navigate = () => {
      setLocation((previous) => readLocation((previous.focus?.seq ?? 0) + 1))
      setHistory(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useLayoutEffect(() => {
    document.documentElement.lang = locale
    document.title = `AIR · ${isBookPage(view) ? t[view] : t.title}`
  }, [locale, t, view])
  function update(edit: Edit) {
    if ('goal' in edit) setAchievement(undefined)

    const saved = load()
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
    if (localOnly) {
      setData({ progress: next, error: 'storage' })
      return false
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setData({ progress: next, error: null })
      return true
    } catch {
      setData({ progress: next, error: 'storage' })
      return false
    }
  }
  function open(id: string) {
    setHistory((previous) => (previous ? pushHistory(previous, id) : { entries: [id], index: 0 }))
  }
  const reader = { ch, progress, nodes, t, open, update, route, achievement, pin }
  function navigateTo(url: string) {
    if (location.hash !== url) window.history.pushState(null, '', url)
    setLocation((previous) => readLocation((previous.focus?.seq ?? 0) + 1))
    setHistory(undefined)
    window.scrollTo(0, 0)
  }
  function resume(id: string) {
    navigateTo(href(reader, 'read', cards[id]!.section))
    if (view === 'home') resumeTarget.current = id
  }
  const resumeTarget = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (view !== 'read') return
    const id = resumeTarget.current ?? focus?.id
    if (!id) return
    resumeTarget.current = null
    const link = document.querySelector<HTMLElement>(`[data-reading-id="${CSS.escape(id)}"]`)
    link?.focus({ preventScroll: true })
    link?.scrollIntoView({ block: 'center' })
  }, [routeLocation, view, focus?.id])
  function chooseGoal(id: string) {
    const chapter = goalOptions(ch).some((g) => g.id === id) ? ch : chapterOf(cards[id]!)
    update({ chapter: chapter.id, goal: id })
    if (view === 'achievements') setAchievement(id)
    setHistory(undefined)
    location.hash = href(reader, 'guide', chapter.sections[0])
  }
  function goTo(id: string) {
    const card = cards[id]!
    const view = count(chapterOf(card)) ? 'chart' : 'read'
    navigateTo(href(reader, view, card.section) + '/' + id)
  }
  function locate(id: string) {
    goTo(id)
    open(id)
  }
  return (
    <SiteShell
      locale={locale}
      theme={coastTheme}
      onLocaleChange={(lang) => {
        // A link can change the hash before React receives the hashchange event.
        location.hash = ['#', lang, ...location.hash.split('/').slice(2)].join('/')
      }}
      brand={
        <a className="logo" href={'#/' + locale}>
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
      ) : isBookPage(view) ? (
        <Book reader={reader} page={view} focus={focus} locate={locate} chooseGoal={chooseGoal} />
      ) : (
        <Workspace reader={reader} view={view} section={section} focus={focus} locate={locate} resume={resume} />
      )}
      {history && (
        <Drawer
          goTo={goTo}
          reader={reader}
          history={history}
          setHistory={setHistory}
          chooseGoal={chooseGoal}
          close={() => setHistory(undefined)}
        />
      )}
    </SiteShell>
  )
}

const root = document.getElementById('root')!
// Keep the shared skip link local to the current hash route.
root.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('.kg-skip')) {
    event.preventDefault()
    root.querySelector('main')?.focus()
  }
})
createRoot(root).render(<App />)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('AIR offline setup failed', error))
}
