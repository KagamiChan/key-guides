import { useEffect, useState } from 'react'
import { m } from '@key-guides/web-kit/i18n'
import type { SearchArtifact, GuideNode } from '@key-guides/core'
import { kindLabel, type Guide } from './model.ts'
import { Modal } from './sheet.tsx'

export async function searchIndex(g: Guide, source: SearchArtifact) {
  const { default: MiniSearch } = await import('minisearch')
  const index = new MiniSearch({ fields: ['text'] })
  const docs = source.documents.filter((d) => !g.hidden.has(d.id)).map((d) => ({ ...d, text: d.text[g.key] }))
  index.addAll(docs)
  return (input: string, kind?: GuideNode['kind']) => {
    const query = input.trim().toLowerCase()
    const hits = new Map(index.search(query, { prefix: true }).map(({ id, score }) => [id, score]))
    const menu = /^#?(\d+)$/.exec(query)
    return docs
      .filter((d) => !kind || d.kind === kind)
      .flatMap((d) => {
        const text = d.text.toLowerCase()
        if (menu) return d.kind === 'menu' && text.split(g.sep)[0] === '#' + menu[1] ? [{ ...d, score: 1 }] : []
        const score = text.includes(query) ? Infinity : hits.get(d.id)
        return score ? [{ ...d, score }] : []
      })
      .sort((a, b) => b.score - a.score)
  }
}

export function SearchSpotlight({
  guide,
  load,
  close,
}: {
  guide: Guide
  load: () => Promise<SearchArtifact>
  close: () => void
}) {
  const [limit, more] = useState(40)
  const [query, type] = useState('')
  const [kind, filter] = useState<GuideNode['kind']>()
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
    <Modal {...opts} title={m.ui_search({}, opts)} close={close}>
      <input
        className="kg-button w-full"
        aria-label={m.ui_search({}, opts)}
        value={query}
        onChange={(e) => type(e.target.value)}
      />
      <div className="flex flex-wrap gap-1">
        {([undefined, 'menu', 'option', 'condition', 'condition_branch', 'ending', 'event'] as const).map((k) => (
          <button className="kg-button" key={k ?? 'all'} aria-pressed={k === kind} onClick={() => filter(k)}>
            {k ? kindLabel(k, guide.locale) : m.ui_all_kinds({}, opts)}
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
      {hits.slice(0, limit).map((hit) => (
        <a key={hit.id} className="block border-t pt-2" href={guide.href({ ...hit, label: hit.text })} onClick={close}>
          <small>
            {guide.titles.get(hit.section)}
            {guide.sep}
            {kindLabel(hit.kind, guide.locale)}
          </small>
          <span className="block">{hit.text}</span>
        </a>
      ))}
      {hits.length > limit && (
        <button className="kg-button" onClick={() => more(limit + 40)}>
          {m.ui_more({}, opts)}
        </button>
      )}
    </Modal>
  )
}
