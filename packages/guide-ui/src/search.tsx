import { useEffect, useRef, useState } from 'react'
import { m } from '@key-guides/web-kit/i18n'
import type { SearchArtifact, GuideNode } from '@key-guides/core'
import { Prompt } from './nodes.tsx'
import { promptLine, kindLabel, type Guide } from './model.ts'
import { Modal } from './sheet.tsx'

type SearchKind = GuideNode['kind'] | 'achievements'
export async function searchIndex(g: Guide, source: SearchArtifact) {
  const { default: MiniSearch } = await import('minisearch')
  const index = new MiniSearch({ fields: ['text', 'tags'] })
  const opts = { locale: g.locale }
  const docs: { id: string; section: string; kind: SearchKind; text: string; tags: string }[] = source.documents.map(
    ({ id, section, kind, text, revealed, facets }) => ({
      id,
      section,
      kind,
      text: (g.spoilers && revealed ? revealed : text)[g.key],
      tags: facets.map((key) => m[`ui_${key}`]({}, opts)).join(g.sep),
    }),
  )
  g.manifest.achievements.forEach((a, i) =>
    docs.push({
      id: a.apiKey,
      section: '',
      tags: '',
      kind: 'achievements',
      text: [m.ui_achievements({}, opts), g.achievement(i), m.ui_unverified({}, opts)].join(g.sep),
    }),
  )
  index.addAll(docs)
  return (input: string, kind?: SearchKind) => {
    const query = input.trim().toLowerCase()
    const hits = new Map(index.search(query, { prefix: true }).map(({ id, score }) => [id, score]))
    const menu = /^#?(\d+)$/.exec(query)
    return docs
      .filter((d) => !kind || d.kind === kind)
      .flatMap((d) => {
        const text = d.text.toLowerCase()
        if (menu) return d.kind === 'menu' && text.split(g.sep)[0] === '#' + menu[1] ? [{ ...d, score: 1 }] : []
        const score = text.includes(query) || d.tags.toLowerCase().includes(query) ? Infinity : hits.get(d.id)
        return score ? [{ ...d, score }] : []
      })
      .sort((a, b) => b.score - a.score)
  }
}

export function SearchSpotlight({
  guide,
  load,
  section,
  onResult,
  close,
}: {
  guide: Guide
  load: () => Promise<SearchArtifact>
  section: string
  onResult: (id: string) => void
  close: () => void
}) {
  const pending = useRef<string | undefined>(undefined)
  const input = useRef<HTMLInputElement>(null)
  const [limit, more] = useState(40)
  const [query, type] = useState('')
  const [kind, filter] = useState<SearchKind>()
  const [search, set] = useState<Awaited<ReturnType<typeof searchIndex>> | null>()
  const opts = { locale: guide.locale }
  useEffect(() => {
    let active = true
    load()
      .then((data) => searchIndex(guide, data))
      .then(
        (fn) => {
          if (active) set(() => fn)
        },
        () => {
          if (active) set(null)
        },
      )
    return () => {
      active = false
    }
  }, [load, guide])
  const hits = search?.(query, kind) ?? []
  return (
    <Modal
      {...opts}
      title={m.ui_search({}, opts)}
      close={close}
      initialFocus={input}
      afterClose={() => {
        if (pending.current) onResult(pending.current)
      }}
    >
      <label className="block font-medium">
        {m.ui_query({}, opts)}
        <input
          ref={input}
          className="mt-2 block w-full rounded-lg border-2 border-(--accent) px-3 py-2"
          value={query}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-1">
        {([undefined, 'menu', 'option', 'ending', 'event', 'condition', 'achievements'] as const).map((k) => (
          <button className="kg-button" key={k ?? 'all'} aria-pressed={k === kind} onClick={() => filter(k)}>
            {k === 'achievements'
              ? m.ui_achievements({}, opts)
              : k
                ? kindLabel(k, guide.locale)
                : m.ui_all_kinds({}, opts)}
          </button>
        ))}
      </div>
      <p role="status">
        {search
          ? m.ui_results({ count: hits.length }, opts)
          : search === null
            ? m.ui_failure({}, opts)
            : m.ui_loading({}, opts)}
      </p>
      {hits.slice(0, limit).map((hit) =>
        hit.kind === 'achievements' ? (
          <p key={hit.id} className="border-t py-2">
            {hit.text}
          </p>
        ) : (
          <a
            key={hit.id}
            className="block border-t pt-2"
            href={guide.href({ ...hit, label: hit.text })}
            onClick={(event) => {
              if (hit.section !== section || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              pending.current = hit.id
              close()
            }}
          >
            <small>
              {guide.titles.get(hit.section)}
              {guide.sep}
              {kindLabel(hit.kind, guide.locale)}
            </small>
            <span className="block">
              {hit.kind === 'menu'
                ? hit.text.split(guide.sep).map((part, i) => (
                    <span key={i}>
                      {i > 0 && guide.sep}
                      <Prompt parts={promptLine(part, guide.sep)} />
                    </span>
                  ))
                : hit.text}
            </span>
          </a>
        ),
      )}
      {hits.length > limit && (
        <button className="kg-button" onClick={() => more(limit + 40)}>
          {m.ui_more({}, opts)}
        </button>
      )}
    </Modal>
  )
}
