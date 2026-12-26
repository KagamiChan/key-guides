import { useEffect, useMemo, useState } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import type { Lang, PublicationManifest, SectionArtifact, PlannerArtifact } from '@key-guides/core'
import type { PublicationSource } from '@key-guides/web-kit/publication'
import { m } from '@key-guides/web-kit/i18n'
import { createGuide } from './model.ts'
import { FlowchartView, ChapterReadingView } from './views.tsx'
import { SearchSpotlight } from './search.tsx'
import { SideSheet } from './sheet.tsx'
import { CompanionPanel } from './companion.tsx'
import { planRun, useProgress } from './progress.ts'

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
  const [failed, fail] = useState(false)
  const [spoilers, reveal] = useState(false)
  const [search, searching] = useState(false)
  const [detail, setDetail] = useState<string>()
  const [located, locate] = useState<{ id: string }>()
  const [join, setJoin] = useState<string>()
  const [tab, select] = useState(reading ? 'read' : 'chart')
  const store = useProgress(manifest.game, manifest.hash, section.id)
  const opts = { locale }
  const run = useMemo(() => full && planRun(full.planner, store.history, store.goal), [full, store.history, store.goal])
  const guide = useMemo(
    () =>
      createGuide(
        manifest,
        full?.sections ?? sections,
        locale,
        spoilers,
        full?.planner,
        run?.status,
        run?.current?.row,
      ),
    [manifest, sections, locale, spoilers, full, run],
  )
  const [requested, requirePlan] = useState(false)
  function visit(id: string) {
    const n = guide.nodes.get(id)!
    if (n.details.some((d) => d.source === 'derived' && ['fork', 'guidance', 'choice_effect'].includes(d.fact.kind)))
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
        locate({ id })
        open(id)
      }
    }
    follow()
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [section])
  function focus(id: string) {
    if (manifest.owners[id] !== section.id) {
      location.href = guide.href(guide.link(id))
      return
    }
    select('chart')
    locate({ id })
  }
  return (
    <>
      <h1 className="mb-4 text-3xl font-light">{guide.titles.get(section.id)}</h1>
      <Tabs.Root value={tab} onValueChange={select}>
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
          <button className="kg-button" onClick={() => searching(true)}>
            {m.ui_search({}, opts)}
          </button>
          <button className="kg-button" aria-pressed={planning} onClick={() => request(!planning)}>
            {m.ui_my_guide({}, opts)}
          </button>
        </div>
        {needed &&
          !full &&
          (failed ? (
            <button className="kg-button" onClick={() => fail(false)}>
              {m.ui_failure({}, opts)}
              {guide.sep}
              {m.ui_retry({}, opts)}
            </button>
          ) : (
            <p role="status">{m.ui_loading({}, opts)}</p>
          ))}
        <div className={'grid items-start gap-4 ' + (planning && full ? 'lg:grid-cols-[minmax(0,1fr)_20rem]' : '')}>
          <div className="min-w-0">
            <Tabs.Content value="chart">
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
          {planning && run && (
            <div className="order-first lg:order-last">
              <CompanionPanel guide={guide} store={store} run={run} join={join} open={open} />
            </div>
          )}
        </div>
      </Tabs.Root>
      {search && <SearchSpotlight guide={guide} load={source.search} close={() => searching(false)} />}
      {detail && (
        <SideSheet
          guide={guide}
          key={detail}
          id={detail}
          onVisit={visit}
          close={() => setDetail(undefined)}
          locate={focus}
          actions={(id) => (
            <>
              {requested && !full && <p role="status">{failed ? m.ui_failure({}, opts) : m.ui_loading({}, opts)}</p>}
              {guide.nodes.get(id)?.kind === 'menu' && store.history.kind === 'unknown' && (
                <button
                  className="kg-button"
                  onClick={() => {
                    request(true)
                    setJoin(id)
                    setDetail(undefined)
                  }}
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
