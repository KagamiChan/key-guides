import { useEffect, useMemo, useRef, useState } from 'react'
import {
  filterSearch,
  guideMatches,
  messages,
  SearchFilters,
  type GuideHit,
  type GuideNode,
  type Locale,
  type SearchCategory,
} from '@key-guides/ui'
import { Search as Icon } from 'lucide-react'
import type { Guide, Menu } from './catalog'
import { positions, translate } from './words'
import { pageLabel, pages } from './pages'

// Fold full-width ASCII without changing the length of quoted text for highlighting.
function foldWidth(text: string) {
  return text.replace(/[！-～　]/g, (char) => char.normalize('NFKC'))
}

export function search(g: Guide, query: string, spoilers: boolean, nodes: Map<string, GuideNode>) {
  const q = foldWidth(query.trim()).toLowerCase()
  if (!q) return []
  const numbered = /^(#|q)\d+(\.\d+)?$/.test(q)
  const direct = g.aliases.get(numbered ? q.toUpperCase() : q)
  const word = new RegExp(
    String.raw`(?<![\p{L}\p{N}])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`,
    'iu',
  )
  const hits: { id: string; rank: number; match: string }[] = []
  function add(id: string, fields: string[]) {
    const terms = fields.map((term) => foldWidth(term).toLowerCase())
    let index = terms.indexOf(q)
    let rank = direct === id || index === 0 ? 0 : 1
    if (index < 0 && !numbered) {
      index = terms.findIndex((term) => word.test(term))
      rank = 2
      if (index < 0) {
        index = terms.findIndex((term) => term.includes(q))
        rank = 3
      }
    }
    if (index >= 0) hits.push({ id, match: fields[index]!, rank })
  }
  for (const item of g.search) {
    const node = nodes.get(item.id)!
    const fields = [node.title, node.chapter, ...item.aliases]
    if (node.kind === 'condition-branch') {
      // The compiler also indexes the parent predicate on each arm.
      fields.push(...Object.values(g.cards[item.id]!.title))
    } else if (spoilers || (node.kind !== 'ending' && node.kind !== 'event')) {
      fields.push(...item.en, ...item.zh, ...item.ja)
    }
    if (node.kind === 'condition') fields.push(...node.checks)
    if (node.kind === 'choice-menu') {
      const note = g.details.notes[item.id]!
      fields.push(...note.summary)
      if (spoilers && note.outcome) fields.push(...note.outcome)
    }
    if (node.kind === 'choice-option' && spoilers) fields.push(...g.details.notes[node.menu.id]!.options[node.index]!)
    add(item.id, fields)
  }
  g.editorial.intro.forEach(({ heading, body }, i) => add('intro/' + i, [...heading, ...body]))
  return hits.sort((a, b) => a.rank - b.rank)
}

function highlight(text: string, query: string) {
  const start = foldWidth(text).toLowerCase().indexOf(query.toLowerCase())
  if (!query || start < 0) return text
  const end = start + query.length
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  )
}

export function Search({
  guide,
  ids,
  nodes,
  locale,
  spoilers,
  open,
}: {
  guide: Guide
  ids: Set<string>
  nodes: Map<string, GuideNode>
  locale: Locale
  spoilers: boolean
  open: (id: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<SearchCategory>('all')
  const [visible, setVisible] = useState(false)
  const [active, setActive] = useState(0)
  const m = messages[locale]
  const t = translate(locale)
  function show() {
    if (dialog.current?.closest('[inert], [aria-hidden="true"]')) return
    setVisible(true)
    dialog.current?.showModal()
    dialog.current?.querySelector('input')?.focus()
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const term = foldWidth(query.trim())
  const hits = useMemo<({ id: string; match: string } | GuideHit)[]>(() => {
    if (!visible) return []
    if (!term) return [...ids].filter((id) => !('owner' in guide.cards[id]!)).map((id) => ({ id, match: '' }))
    return [
      ...search(guide, term, spoilers, nodes),
      ...guideMatches({
        query: term,
        fold: foldWidth,
        locale,
        spoilers,
        savePoints: guide.savePoints,
        menuNumber: (id) => (guide.cards[id] as Menu).number,
        pages: pages.map((page) => ({ page, title: pageLabel(page, locale) })),
      }),
    ]
  }, [visible, term, guide, ids, locale, spoilers, nodes])
  const { counts, results } = filterSearch(hits, nodes, category)
  function change(value: string) {
    setQuery(value)
    setActive(0)
  }
  function choose(hit: (typeof hits)[number]) {
    dialog.current?.close()
    if (hit.id.startsWith('intro/')) location.hash = '/' + locale + '/' + hit.id
    else if ('page' in hit) location.hash = '/' + locale + '/' + hit.page
    else open('menu' in hit ? hit.menu : hit.id)
  }
  useEffect(() => {
    dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active, query, category])
  return (
    <>
      <button className="search-toggle" aria-label={m.search} onClick={show}>
        <Icon />
        <span>{m.search}</span>
        <kbd>Ctrl / ⌘ K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label={m.search}
        onClose={() => {
          change('')
          setCategory('all')
          setVisible(false)
        }}
      >
        <div className="kg-row">
          <Icon />
          <input
            type="search"
            value={query}
            aria-label={m.search}
            placeholder={t('搜索选项或编号，如 #85', 'Search text or number, e.g. #85', '選択肢や番号で検索（例 #85）')}
            role="combobox"
            aria-controls="hits"
            aria-expanded={!!results.length}
            aria-activedescendant={results.length ? 'hit-' + active : undefined}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                e.preventDefault()
                dialog.current?.close()
                return
              }
              if (!results.length) return
              if (e.key === 'Enter') {
                e.preventDefault()
                choose(results[active]!)
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
              }
            }}
          />
          <button className="kg-link" onClick={() => dialog.current?.close()}>
            {m.close}
          </button>
        </div>
        <SearchFilters
          locale={locale}
          category={category}
          counts={counts}
          onChange={(key) => {
            setCategory(key)
            setActive(0)
            dialog.current?.querySelector('input')?.focus()
          }}
        />
        {!term && (
          <div className="examples kg-row">
            {t('试试', 'Try', '検索例')}
            {['#85', '#59.2', t('继续睡觉', 'Keep sleeping', 'このまま寝る')].map((example) => (
              <button
                className="kg-link"
                key={example}
                onClick={() => {
                  change(example)
                  dialog.current?.querySelector('input')?.focus()
                }}
              >
                {example}
              </button>
            ))}
          </div>
        )}
        <p role="status">
          {!term && t('本章节 · ', 'Current chapter · ', 'この章 · ')}
          {results.length} {t('项结果', results.length === 1 ? 'result' : 'results', '件')}
          {!counts.all &&
            t(
              ' · 试试短词或题号 #85',
              ' · Try fewer words or a menu number like #85.',
              ' · 短い語句や番号（#85）で再検索',
            )}
        </p>
        <div className="results" role="listbox" id="hits" aria-label={m.search} key={category + query}>
          {results.map((hit, index) => {
            const { id, match } = hit
            const node = nodes.get(id)
            const title =
              'title' in hit
                ? hit.title
                : (node?.title ?? guide.editorial.intro[Number(id.split('/')[1])]!.heading[positions[locale]])
            const number =
              node?.kind === 'choice-option'
                ? '#' + (guide.cards[node.menu.id] as Menu).number + '.' + (node.index + 1)
                : ''
            const label = node
              ? [node.chapter, m[node.kind], number].filter(Boolean).join(' · ')
              : pageLabel('title' in hit ? 'guide' : 'intro', locale)
            const excerpt =
              match &&
              !foldWidth(label + title)
                .toLowerCase()
                .includes(term.toLowerCase())
            return (
              <button
                key={id}
                role="option"
                id={'hit-' + index}
                aria-selected={active === index}
                tabIndex={-1}
                onClick={() => choose(hit)}
              >
                <small>{highlight(label, term)}</small>
                {highlight(title, term)}
                {excerpt && <small>{highlight(match, term)}</small>}
              </button>
            )
          })}
        </div>
      </dialog>
    </>
  )
}
