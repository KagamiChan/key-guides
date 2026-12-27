import { useEffect, useMemo, useRef, useState } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import type { Lang, PublicationManifest, SectionArtifact, PlannerArtifact } from '@key-guides/core'
import type { PublicationSource } from '@key-guides/web-kit/publication'
import { m } from '@key-guides/web-kit/i18n'
import { createGuide, entryNote } from './model.ts'
import { Inline } from './nodes.tsx'
import { FlowchartView, ChapterReadingView } from './views.tsx'
import { SearchSpotlight } from './search.tsx'
import { SideSheet } from './sheet.tsx'
import { CompanionPanel } from './companion.tsx'
import { chapterGoals, planRun, useProgress } from './progress.ts'

type Chapter = {
  manifest: PublicationManifest
  sections: SectionArtifact[]
  locale: Lang
  source: PublicationSource
  reading?: boolean
  node?: string
}
export function Walkthrough(props: Chapter) {
  return <ChapterView key={props.manifest.hash + props.sections[0].id} {...props} />
}
function ChapterView({ manifest, sections, locale, source, reading, node }: Chapter) {
  const section = sections[0]
  const [full, setFull] = useState<{ planner: PlannerArtifact; sections: SectionArtifact[] }>()
  const [planning, request] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef(false)
  const chart = useRef<HTMLDivElement>(null)
  const [failed, fail] = useState(false)
  const [spoilers, reveal] = useState(false)
  const [search, searching] = useState(false)
  const [detail, setDetail] = useState<string>()
  const [located, locate] = useState<{ id: string; focus: boolean }>()
  const [join, setJoin] = useState<string>()
  const [tab, select] = useState(reading ? 'read' : 'chart')
  const store = useProgress(manifest, section.id)
  const opts = { locale }
  const run = useMemo(() => full && planRun(full.planner, store.history, store.goal), [full, store.history, store.goal])
  const guide = useMemo(
    () => createGuide(manifest, full?.sections ?? sections, locale, spoilers, full?.planner, run?.status, run?.scope),
    [manifest, sections, locale, spoilers, full, run],
  )
  const [requested, requirePlan] = useState(false)
  function changeMode(mode: string, id?: string) {
    select(mode)
    const url = new URL(location.href)
    if (mode === 'read') url.searchParams.set('view', 'reading')
    else url.searchParams.delete('view')
    if (id) {
      url.searchParams.delete('node')
      url.hash = encodeURIComponent(id)
    }
    history.replaceState(history.state, '', url)
  }
  function showGuide() {
    pendingFocus.current = true
    request(true)
  }
  useEffect(() => {
    if (!pendingFocus.current || !planning || !store.ready) return
    const target = panel.current?.querySelector<HTMLElement>('select:enabled,button:enabled')
    if (target) {
      pendingFocus.current = false
      target.focus()
    } else panel.current?.focus()
  }, [planning, run, store.ready, failed, join])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || document.querySelector('[role=dialog]'))
        return
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input,textarea,select')))
        return
      if (e.ctrlKey || e.metaKey ? e.key.toLowerCase() !== 'k' : e.key !== '/') return
      e.preventDefault()
      searching(true)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  function visit(id: string) {
    const n = guide.nodes.get(id)!
    if (
      n.kind === 'option' ||
      n.kind === 'event' ||
      n.details.some(
        (d) => d.scope.kind === 'roots' || (d.source === 'derived' && ['fork', 'guidance'].includes(d.fact.kind)),
      )
    )
      requirePlan(true)
  }
  function open(id: string) {
    visit(id)
    setDetail(id)
  }
  const needed = planning || store.history.kind !== 'unknown' || tab === 'read' || requested
  useEffect(() => {
    if (!needed || full || failed) return
    let active = true
    source.planning(manifest, sections).then(
      (data) => {
        if (active) setFull(data)
      },
      () => {
        if (active) fail(true)
      },
    )
    return () => {
      active = false
    }
  }, [needed, source, manifest, sections, full, failed])
  useEffect(() => {
    function follow() {
      const id = section.nodes.find((n) =>
        location.hash ? encodeURIComponent(n.id) === location.hash.slice(1) : n.id === node,
      )?.id
      if (id) {
        locate({ id, focus: false })
        open(id)
      }
    }
    follow()
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [section.id])
  function focus(id: string) {
    if (manifest.owners[id] !== section.id) {
      location.href = guide.href(guide.link(id))
      return
    }
    changeMode('chart', id)
    locate({ id, focus: true })
  }
  return (
    <>
      <h1 className="mb-4 text-3xl font-light">{guide.titles.get(section.id)}</h1>
      <p className="mb-3 text-sm">
        <Inline guide={guide} line={entryNote(guide, section.id)} />
      </p>
      <Tabs.Root value={tab} onValueChange={changeMode}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Tabs.List className="mr-auto flex gap-1">
            <Tabs.Trigger className="kg-button" value="chart">
              {m.ui_chart({}, opts)}
            </Tabs.Trigger>
            <Tabs.Trigger className="kg-button" value="read">
              {m.ui_read({}, opts)}
            </Tabs.Trigger>
          </Tabs.List>
          <button className="kg-button" aria-pressed={spoilers} onClick={() => reveal(!spoilers)}>
            {m.ui_show_spoilers({}, opts)}
          </button>
          <button className="kg-button" aria-keyshortcuts="Control+k Meta+k /" onClick={() => searching(true)}>
            {m.ui_search({}, opts)} <kbd aria-hidden>/</kbd>
          </button>
          <button
            className="kg-button"
            aria-expanded={planning}
            aria-controls="my-guide"
            onClick={() => (planning ? request(false) : showGuide())}
          >
            {m.ui_my_guide({}, opts)}
          </button>
        </div>
        <div className={'grid items-start gap-4 ' + (planning && full ? 'lg:grid-cols-[minmax(0,1fr)_20rem]' : '')}>
          <div
            id="my-guide"
            ref={panel}
            tabIndex={-1}
            hidden={!planning && (!needed || !!full)}
            className={planning && full ? 'min-w-0 lg:col-start-2 lg:row-start-1' : 'min-w-0'}
          >
            {needed &&
              !full &&
              (failed ? (
                <button
                  className="kg-button"
                  onClick={() => {
                    pendingFocus.current = planning
                    fail(false)
                  }}
                >
                  {m.ui_failure({}, opts)}
                  {guide.sep}
                  {m.ui_retry({}, opts)}
                </button>
              ) : tab === 'read' ? (
                <p>
                  {m.ui_static_notice({}, opts)}{' '}
                  <a className="underline" href={'/' + guide.key + '/guide-markdown/' + section.id}>
                    {m.ui_static_link({}, opts)}
                  </a>
                </p>
              ) : (
                <p role="status">{m.ui_loading({}, opts)}</p>
              ))}
            {planning && run && (
              <>
                <CompanionPanel section={section.id} guide={guide} store={store} run={run} join={join} open={open} />
                <button
                  className="kg-button mt-2"
                  onClick={() => {
                    const id = run.current?.site
                    if (id) focus(id)
                    else {
                      changeMode('chart')
                      requestAnimationFrame(() => chart.current?.focus())
                    }
                  }}
                >
                  {m.ui_chart({}, opts)} →
                </button>
              </>
            )}
          </div>
          <div className="min-w-0">
            <Tabs.Content value="chart" ref={chart}>
              <FlowchartView
                guide={guide}
                section={section}
                open={open}
                traversed={run?.traversed}
                current={run?.current?.site}
                locate={located}
              />
            </Tabs.Content>
            <Tabs.Content value="read">
              <ChapterReadingView guide={guide} section={section} open={open} pin={store.pin} setPin={store.setPin} />
            </Tabs.Content>
          </div>
        </div>
      </Tabs.Root>
      {search && (
        <SearchSpotlight
          guide={guide}
          load={source.search}
          close={() => searching(false)}
          onResult={(id) => {
            changeMode(tab, id)
            locate({ id, focus: false })
            open(id)
          }}
          section={section.id}
        />
      )}
      {detail && (
        <SideSheet
          guide={guide}
          key={detail}
          id={detail}
          onVisit={visit}
          close={() => setDetail(undefined)}
          locate={focus}
          actions={(id, leave) => (
            <>
              {requested && !full && <p role="status">{failed ? m.ui_failure({}, opts) : m.ui_loading({}, opts)}</p>}
              {guide.nodes.get(id)?.kind === 'event' &&
                full &&
                chapterGoals(
                  full.planner,
                  store.history.kind === 'unknown' ? 0 : store.history.root,
                  store.history.kind === 'confirmed' ? store.history.linked?.root : undefined,
                ).has(id) && (
                  <button
                    className="kg-button"
                    onClick={() =>
                      leave(() => {
                        store.setGoal(id)
                        showGuide()
                      })
                    }
                  >
                    {m.ui_plan_event({}, opts)}
                  </button>
                )}
              {guide.nodes.get(id)?.kind === 'menu' && store.history.kind === 'unknown' && (
                <button
                  className="kg-button"
                  onClick={() =>
                    leave(() => {
                      setJoin(id)
                      showGuide()
                    })
                  }
                >
                  {m.ui_join({}, opts)}
                </button>
              )}
            </>
          )}
        />
      )}
    </>
  )
}
