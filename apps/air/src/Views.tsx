import { Fragment, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { GitFork, Map as MapIcon, Search, X } from 'lucide-react'
import { m } from '@key-guides/web-kit/i18n'
import { layout } from '@key-guides/layout'
import {
  ChapterReadingView,
  filterSearch,
  FlowchartCanvas,
  guideMatches,
  nodeTitle,
  ReadingPinButton,
  SearchFilters,
  type SearchCategory,
} from '@key-guides/ui'
import {
  achievements,
  menus as directory,
  manifest,
  landings,
  answerId,
  answerLabel,
  chapterName,
  chapterOf,
  chapters,
  events as summaries,
  historyLabel,
  menuNumber,
  savePoints,
  skipCauses,
} from './catalog'
import { foldSearch, createSearch, overviewMatch } from './search'
import type { EditorialBundle } from '@key-guides/model'
import type { Reader } from './Guide'

const graphemes = new Intl.Segmenter()

function highlight(text: string, query: string) {
  const term = foldSearch(query).trim()
  const match = foldSearch(text).indexOf(term)
  if (!term || match < 0) return text

  // NFKC can expand a single glyph (e.g. … into ...). Keep the original graphemes intact.
  let offset = 0,
    start = 0,
    end = 0
  for (const { index, segment } of graphemes.segment(text)) {
    if (offset <= match) start = index
    offset += foldSearch(segment).length
    end = index + segment.length
    if (offset >= match + term.length) break
  }
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  )
}

export function Find({ reader, pages }: { reader: Reader; pages: readonly { page: string; title: string }[] }) {
  const { t, open, nodes } = reader
  const { cards } = reader.data
  const [failed, setFailed] = useState(false)
  const locale = t.locale === 'zh' ? 'zh-CN' : t.locale
  const [index, setIndex] = useState<{ matches: ReturnType<typeof createSearch>; intro: EditorialBundle['intro'] }>()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<SearchCategory>('all')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const pending = useRef<(() => void) | undefined>(undefined)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open], [role=dialog]')
      ) {
        event.preventDefault()
        previousFocus.current = document.activeElement as HTMLElement
        trigger.current?.click()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const hits = useMemo(() => index?.matches(query) ?? [], [query, index])
  const term = foldSearch(query).trim()
  const overview = overviewMatch(query)
  const links = !query.trim() ? chapters : overview ? [overview] : []
  const extra = guideMatches({
    locale: t.locale,
    query,
    fold: foldSearch,
    savePoints,
    menuNumber,
    spoilers: reader.progress.spoilers,
    pages: [
      ...pages,
      ...(index?.intro ?? []).map(({ heading, body }, i) => ({
        page: 'intro/' + i,
        title: t.text(heading),
        fields: [...heading, ...body],
      })),
    ],
  })
  const { counts, results } = filterSearch([...links, ...hits, ...extra], nodes, category)
  return (
    <Dialog.Root
      onOpenChange={(visible) => {
        if (visible && !index) {
          setFailed(false)
          void Promise.all([reader.search(), import('./editorial')]).then(
            ([matches, { editorial }]) => setIndex({ matches, intro: editorial.intro }),
            () => setFailed(true),
          )
        }
        if (!visible) {
          setQuery('')
          setCategory('all')
          setActive(0)
        }
      }}
    >
      <Dialog.Trigger ref={trigger} className="nav-item find" aria-label={t.search}>
        <Search size={18} />
        <span>{t.search}</span>
        <kbd>Ctrl+K</kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="kg-overlay" />
        <Dialog.Content
          className="kg-search"
          lang={t.locale}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            inputRef.current?.focus()
          }}
          onCloseAutoFocus={(e) => {
            if (pending.current) pending.current()
            else if (previousFocus.current && previousFocus.current !== document.body) {
              e.preventDefault()
              previousFocus.current.focus()
            }
            previousFocus.current = null
            pending.current = undefined
          }}
        >
          <div className="kg-row">
            <Dialog.Title>
              {t.search} · {results.length}
            </Dialog.Title>
            <Dialog.Close className="kg-close" aria-label={t.close}>
              <X />
            </Dialog.Close>
          </div>
          <input
            ref={inputRef}
            type="search"
            readOnly={!index}
            aria-label={t.search}
            placeholder={t.searchHint}
            value={query}
            aria-controls="air-results"
            aria-activedescendant={results.length ? 'hit-' + active : undefined}
            autoComplete="off"
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !results.length) return
              const rows = list.current!.children
              if (e.key === 'Enter') {
                e.preventDefault()
                rows[active]!.querySelector<HTMLElement>('button,a')!.click()
              }
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
              e.preventDefault()
              const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
              setActive(next)
              rows[next]!.scrollIntoView({ block: 'nearest' })
            }}
          />
          <SearchFilters
            locale={t.locale}
            category={category}
            counts={counts}
            onChange={(key) => {
              setCategory(key)
              setActive(0)
              inputRef.current?.focus()
            }}
          />
          <div role="status" className="muted">
            {failed
              ? m.ui_search_index_error({}, { locale })
              : !index
                ? m.ui_search_index_loading({}, { locale })
                : !results.length
                  ? t.empty
                  : !query.trim()
                    ? t.examples
                    : t.results + ' · ' + results.length}
          </div>
          <ul id="air-results" role="listbox" aria-label={t.results} ref={list} key={category + query}>
            {results.map((hit, index) => {
              const option = { id: 'hit-' + index, role: 'option', 'aria-selected': active === index, tabIndex: -1 }
              const { id } = hit
              if ('sections' in hit) {
                const view = !query.trim() && (id === 'DREAM' || id === 'AIR') ? 'chart' : 'read'
                return (
                  <li role="presentation" key={id}>
                    <Dialog.Close asChild>
                      <a {...option} href={href(reader, view, hit.sections[0])}>
                        {chapterName(hit, t)} · {t[view === 'chart' ? 'chart' : 'reading']}
                      </a>
                    </Dialog.Close>
                  </li>
                )
              }
              if ('match' in hit) {
                const content = (
                  <>
                    <span>{highlight(hit.title, query)}</span>
                    {hit.match !== hit.title && <small>{highlight(hit.match, query)}</small>}
                  </>
                )
                return (
                  <li role="presentation" key={id}>
                    <Dialog.Close
                      {...option}
                      onClick={() => {
                        pending.current = () => {
                          if ('page' in hit)
                            reader.navigate('/' + t.locale + '/' + hit.page.replace(/^intro\/?/, 'guide/intro?node='))
                          else open(hit.menu)
                        }
                      }}
                    >
                      {content}
                    </Dialog.Close>
                  </li>
                )
              }
              const { excerpt } = hit
              const node = nodes.get(id)!
              const card = cards[id]!
              const owner = card.semanticKind === 'choice-option' ? nodes.get(card.owner) : undefined
              const title = nodeTitle(node)
              const visible = reader.progress.spoilers || (node.kind !== 'ending' && node.kind !== 'event')
              const hiddenMatch =
                (hit.routeMatch || (!visible && excerpt)) &&
                !foldSearch(title).includes(term) &&
                !foldSearch(owner?.title ?? '').includes(term)
              return (
                <li role="presentation" key={id}>
                  <Dialog.Close
                    {...option}
                    onClick={() => {
                      pending.current = () => open(id)
                    }}
                  >
                    <small>
                      {chapterName(chapterOf(card), t)} · {t[node.kind]}
                      {owner && highlight(' · ' + owner.title, query)}
                    </small>
                    <span>{highlight(title, query)}</span>
                    {visible && excerpt && !title.includes(excerpt) && !owner?.title.includes(excerpt) && (
                      <small>{highlight(excerpt, query)}</small>
                    )}
                    {hiddenMatch && <small>{t.matchedRoute}</small>}
                  </Dialog.Close>
                </li>
              )
            })}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface ViewProps {
  reader: Reader
  section: string
  focus?: { id: string; seq: number }
}

export function Reading({ reader, section }: ViewProps) {
  const { ch, t, nodes, open, progress } = reader
  const part = ch.reading.find((s) => s.section === section)!
  const summary = summaries.sections[section]!
  const index = ch.reading.indexOf(part)
  if (['SUMMER', 'First Sky'].includes(ch.id)) {
    const sky = ch.id === 'First Sky'
    const ending = part.cards[0]!
    const achievement = achievements.find((a) => a.exitId === ending)!
    return (
      <section className="kg-reading linear">
        <h1>{sky ? t.skyTitle : chapterName(ch, t)}</h1>
        <p className="muted">{t.linear}</p>
        <p>{sky ? t.skyIntro : t.summerIntro}</p>
        <p>{sky ? t.skyAccess : t.access}</p>
        <div className="kg-reading-title">
          <button className="plain" data-reading-id={ending} onClick={() => open(ending)}>
            {t.endingDetails}
          </button>
          <ReadingPinButton pin={reader.pin} locale={t.locale} id={ending} label={nodes.get(ending)!.title} />
        </div>
        <p>{sky ? t.replaySky : t.replaySummer}</p>
        <footer>
          <a href={`/${t.locale}/achievements?node=${encodeURIComponent(ending)}`}>
            Steam · {progress.spoilers ? t.text(achievement.title) : t.achievements}
          </a>
          {!sky && <a href={href(reader, 'chart', 'air')}>AIR →</a>}
          <a href={'/' + t.locale + '/'}>← {t.home}</a>
        </footer>
      </section>
    )
  }
  const previous = ch.reading[index - 1],
    next = ch.reading[index + 1]
  // The July 23 menu is unreachable under both histories and has no chart node.
  const excluded = section === 'air' && skipCauses.find((cause) => cause.id === 'seen233+31358')
  return (
    <ChapterReadingView
      title={part.title[t.locale]}
      pin={reader.pin}
      locale={t.locale}
      nodes={part.cards.map((id) => nodes.get(id)!)}
      onSelect={open}
      spoilerNotice={!progress.spoilers ? t.hide : undefined}
      onLocateInChart={(id) => {
        reader.navigate(href(reader, 'chart', section, id))
      }}
      overview={
        progress.spoilers && (
          <>
            <p>{t.text(summary.summary)}</p>
            {summary.outcome && <p>{t.text(summary.outcome)}</p>}
            {excluded && (
              <details>
                <summary>{t.text(excluded.symptom)}</summary>
                <p>{t.text(excluded.cause)}</p>
              </details>
            )}
          </>
        )
      }
      navigation={
        <>
          {previous && <a href={href(reader, 'read', previous.section)}>← {previous.title[t.locale]}</a>}
          <a href={`/${t.locale}/`}>{t.home}</a>
          {next && <a href={href(reader, 'read', next.section)}>{next.title[t.locale]} →</a>}
        </>
      }
      rail={
        ch.reading.length > 1 && (
          <nav className="sections" aria-label={t.section}>
            {ch.reading.map((item, i) => (
              <a
                key={item.section}
                aria-current={index === i ? 'page' : undefined}
                href={href(reader, 'read', item.section)}
              >
                {item.title[t.locale]}
              </a>
            ))}
          </nav>
        )
      }
    />
  )
}

export type View = 'chart' | 'read' | 'guide' | 'progress'
export function href(reader: Reader, view: View, section = reader.ch.sections[0]!, id?: string) {
  return (
    '/' +
    reader.t.locale +
    '/guide/' +
    section +
    '?view=' +
    (view === 'read' ? 'reading' : view) +
    (id ? '&node=' + encodeURIComponent(id) : '')
  )
}

function ForkNavigator({ reader, target, center }: { reader: Reader; target: string; center: () => void }) {
  const { t, ch, nodes } = reader
  const { cards } = reader.data
  const [origin, setOrigin] = useState<string>()
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => setExpanded(false), [target])
  const card = cards[target]!
  const menu = card.semanticKind === 'choice-option' ? cards[card.owner]! : card
  const link = (id: string) => href(reader, 'chart', manifest.nodeToSection[id], id)
  const menus = useMemo(
    () =>
      directory
        .filter((item) => chapterOf(item) === ch)
        .sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number),
    [ch],
  )
  const answers =
    menu.semanticKind === 'choice-menu'
      ? menu.children.map((id) => {
          const answer = cards[id]!
          if (answer.semanticKind !== 'choice-option') throw Error(id)
          return answer
        })
      : []
  return (
    <>
      <div className="fork-nav">
        <select
          aria-label={t.jumpMenu}
          value=""
          onChange={(e) => {
            setOrigin(undefined)
            setExpanded(false)
            if (e.target.value === target) center()
            else reader.navigate(link(e.target.value))
          }}
        >
          <option disabled value="">
            {t.jump}
          </option>
          {menus.map((m) => (
            <option key={m.id} value={m.id}>
              {m.date} · #{m.number} · {m.title[t.locale]}
            </option>
          ))}
        </select>
        {menu.semanticKind === 'choice-menu' && (
          <button
            className="plain"
            aria-expanded={expanded}
            aria-label={t.fork + ' #' + menu.number}
            onClick={() => {
              center()
              setExpanded(!expanded)
            }}
          >
            <GitFork size={16} />#{menu.number}
          </button>
        )}
      </div>
      {origin && origin !== target && (
        <a className="back-fork" href={link(origin)} onClick={() => setOrigin(undefined)}>
          ← {t.back} #{menuNumber(origin)}
        </a>
      )}
      {expanded && answers.length > 0 && (
        <nav className="fork-links" aria-label={t.fork}>
          <strong>{nodes.get(menu.id)!.title}</strong>
          {answers.map(({ id, next }, index) => (
            <Fragment key={id}>
              <button className="kg-link" onClick={() => reader.open(id)}>
                {nodeTitle(nodes.get(id)!)}
              </button>
              {next !== answers[index + 1]?.next && (
                <a href={link(next)} onClick={() => setOrigin(menu.id)}>
                  → {t.next} · {nodes.get(next)!.title}
                </a>
              )}
            </Fragment>
          ))}
        </nav>
      )}
    </>
  )
}

// The shared minimap projects the whole chapter. Use measured rows for a readable date index instead.
function DateIndex({
  reader,
  host,
  rows,
  target,
  center,
}: {
  reader: Reader
  host: RefObject<HTMLDivElement | null>
  rows: { id: string; x: number; y: number; width: number; height: number }[]
  target: string
  center: () => void
}) {
  const { t, ch } = reader
  const [expanded, setExpanded] = useState(false)
  const [current, setCurrent] = useState(target)
  const { cards } = reader.data
  const menu = cards[current] ?? cards[target]!
  const formatter = useMemo(() => new Intl.DateTimeFormat(t.locale, { month: 'long', day: 'numeric' }), [t])
  const dateLabel = (date: string) => formatter.format(new Date('2000-' + date + 'T12:00'))
  const part = ch.reading.find((item) => item.section === menu.section)!
  const label =
    menu.semanticKind === 'choice-menu' ? dateLabel(menu.date) : part.title[t.locale].replace(/^DREAM(?: · |編・)/, '')
  // AIR is a single reading section spanning several days.
  const bands =
    ch.id === 'AIR'
      ? part.cards
          .flatMap((id) => {
            const card = cards[id]!
            return card.semanticKind === 'choice-menu' ? [card] : []
          })
          .filter((card, index, menus) => card.date !== menus[index - 1]?.date)
          .map((card) => ({
            id: card.id,
            url: href(reader, 'chart', card.section, card.id),
            label: dateLabel(card.date),
            current: menu.semanticKind === 'choice-menu' && card.date === menu.date,
          }))
      : ch.reading.map((item) => ({
          id: item.entries[0]!,
          url: href(reader, 'chart', item.section),
          label: item.title[t.locale].replace(/^DREAM(?: · |編・)/, ''),
          current: item === part,
        }))
  useEffect(() => {
    const el = host.current!.querySelector<HTMLElement>('.kg-scroller')!
    const surface = el.firstElementChild!
    const options = rows.filter(
      (row) => cards[row.id]?.semanticKind === 'choice-menu' || cards[row.id]?.semanticKind === 'ending',
    )
    function measure() {
      const scale = surface.getBoundingClientRect().width / surface.firstElementChild!.clientWidth
      const x = (el.scrollLeft + el.clientWidth / 2) / scale
      const y = (el.scrollTop + el.clientHeight * 0.3) / scale
      const distance = (row: (typeof options)[number]) =>
        Math.hypot(row.x + row.width / 2 - x, row.y + row.height / 2 - y)
      setCurrent(options.reduce((a, b) => (distance(a) < distance(b) ? a : b)).id)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(surface)
    observer.observe(el)
    el.addEventListener('scroll', measure)
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [rows, host, cards])
  return (
    <>
      <button className="map-toggle" aria-expanded={expanded} title={t.map} onClick={() => setExpanded(!expanded)}>
        <MapIcon size={17} />
        <span>
          {t.inView} · <strong>{label}</strong>
        </span>
      </button>
      {expanded && (
        <nav className="date-index" aria-label={t.map}>
          <strong>
            {t.inView} · {label} {menu.semanticKind === 'choice-menu' && '#' + menu.number}
          </strong>
          {bands.map((item) => (
            <a
              key={item.id}
              aria-current={item.current ? 'true' : undefined}
              href={item.url}
              onClick={() => {
                setExpanded(false)
                if (target === item.id) center()
              }}
            >
              {item.label}
            </a>
          ))}
        </nav>
      )}
    </>
  )
}

export function Chart({ reader, section, focus, compact }: ViewProps & { compact: boolean }) {
  const { ch, t, nodes, open, progress } = reader
  const host = useRef<HTMLDivElement>(null)
  const part = ch.reading.find((s) => s.section === section)!
  const target = focus?.id ?? part.entries[0]!
  const { cards, diagram } = reader.data
  const menu = cards[target]!
  const narrow = compact && menu.semanticKind === 'choice-menu' && menu.children.length === 3
  const { goal, first, recommendation: next, live, preview, needsStory, either } = reader.route ?? {}
  const [small, setSmall] = useState(false)
  useLayoutEffect(() => {
    const media = matchMedia('(max-width: 369px)')
    const resize = () => setSmall(media.matches)
    resize()
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  const [heights, setHeights] = useState<Record<string, number>>({})
  const { visible, events } = useMemo(() => {
    const chapter = Object.values(cards).filter((c) => chapterOf(c) === ch)
    const visible: typeof cards = Object.fromEntries(
      chapter.filter((c) => c.semanticKind !== 'event').map((c) => [c.id, c]),
    )
    const events: Record<string, string[]> = {}
    for (const c of chapter)
      if (c.semanticKind === 'event') {
        const owner = answerId([c.owner, c.source.index])
        const group = (events[owner] ??= [])
        group.push(c.id)
      }
    for (const card of chapter) {
      if ('next' in card && !cards[card.next]) {
        // The section boundary is a leaf for layout, linked to the next section in the reader.
        const id = card.next
        const landing = landings[id]!
        // Only outgoing ports belong to the following section.
        const leaf = { ...landing }
        if ('children' in leaf) Reflect.deleteProperty(leaf, 'children')
        visible[id] = leaf
      }
    }
    return { visible, events }
  }, [ch, cards])
  const drawing = useMemo(() => {
    const measure = (id: string) =>
      cards[id]?.semanticKind === 'event' ? (heights[id] ?? 80) : Math.max(52, heights[id] ?? 80)
    const gap = 6
    const inset = 18
    // Reserve a stack under the answer. Its playable wire runs beside the annotations.
    const { boxes, wires, width, height } = layout(
      visible,
      diagram,
      t.locale,
      ({ id }) => events[id]?.reduce((h, event) => h + gap + measure(event), measure(id) + gap) ?? measure(id),
      narrow
        ? { cardWidth: small ? 88 : 106, colGap: 10 }
        : compact
          ? { cardWidth: small ? 132 : 154, colGap: 16 }
          : {},
    )
    const positioned = Object.values(boxes).flatMap((box) => {
      const answer = { ...box, node: nodes.get(box.id)!, height: measure(box.id) }
      let bottom = box.y + answer.height
      return [
        answer,
        ...(events[box.id] ?? []).map((id) => {
          const y = bottom + gap
          bottom = y + measure(id)
          const event = nodes.get(id)!
          const node = progress.spoilers ? event : { ...event, title: event.title.split(' · ')[0]! }
          return { id, x: box.x + inset, y, width: box.width - inset, height: measure(id), node }
        }),
      ]
    })
    return {
      size: { width, height },
      nodes: positioned,
      edges: wires.map((wire) => {
        const badges = [wire.from, wire.to].flatMap((id) => nodes.get(id)!.badges ?? [])
        const state = badges.includes('selectedPath')
          ? ('active' as const)
          : badges.includes('trap')
            ? ('trap' as const)
            : badges.includes('required') || badges.includes('free')
              ? ('plan' as const)
              : undefined
        if (!events[wire.from]) return { ...wire, state }
        const box = boxes[wire.from]!
        const x = box.x + inset / 2
        const path = `M${x} ${box.y + measure(box.id)} V${box.y + box.height} H${box.x + box.width / 2} ${wire.path}`
        return { ...wire, path, state }
      }),
    }
  }, [cards, diagram, visible, events, t.locale, heights, nodes, progress.spoilers, compact, narrow, small])

  // The shared canvas scales a wrapper. Measure unscaled border boxes, including badges.
  useLayoutEffect(() => {
    const observer = new ResizeObserver((entries) => {
      setHeights((previous) => {
        const next = { ...previous }
        let changed = false
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.node!
          const height = entry.borderBoxSize[0]!.blockSize
          if (height > 0 && height !== next[id]) {
            next[id] = height
            changed = true
          }
        }
        return changed ? next : previous
      })
    })
    host.current!.querySelectorAll('[data-node]').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [visible])

  const bounds = useCallback(
    (el: HTMLElement) => {
      const children = menu.semanticKind === 'choice-menu' ? menu.children : []
      const box = el.querySelector('[aria-current="location"]')!.getBoundingClientRect()
      const group = [box, ...children.map((id) => el.querySelector(`[data-node="${id}"]`)!.getBoundingClientRect())]
      const left = Math.min(...group.map((rect) => rect.left))
      const right = Math.max(...group.map((rect) => rect.right))
      return { left, right, top: box.top }
    },
    [menu],
  )
  const center = useCallback(() => {
    const el = host.current!.querySelector<HTMLElement>('.kg-scroller')!
    const viewport = el.getBoundingClientRect()
    const { left, right, top } = bounds(el)
    el.scrollBy((left + right - el.clientWidth) / 2 - viewport.left, top - viewport.top - 32)
  }, [bounds])

  // Preserve the fork's position through zoom, but leave a free pan untouched.
  useLayoutEffect(() => {
    if (!narrow) return
    const el = host.current!.querySelector<HTMLElement>('.kg-scroller')!
    let previousWidth = 0
    let framed = false
    function track() {
      const { top, left, right } = bounds(el)
      // Scale changes can dispatch a scroll before the resize notification.
      if (right - left !== previousWidth) return
      const view = el.getBoundingClientRect()
      framed = top >= view.top && top < view.bottom && left < view.right && right > view.left
    }
    const observer = new ResizeObserver(() => {
      const { left, right } = bounds(el)
      if (previousWidth && previousWidth !== right - left && framed) center()
      previousWidth = right - left
      track()
    })
    el.addEventListener('scroll', track)
    observer.observe(el)
    observer.observe(el.firstElementChild!)
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', track)
    }
  }, [bounds, center, narrow])

  // Reflow moves rows above the viewport. Keep the nearest visible row at its old offset,
  // independently of the location pinned by navigation.
  const previous = useRef<typeof drawing>(undefined)
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = drawing
    if (!before) return
    const el = host.current!.querySelector<HTMLElement>('.kg-scroller')!
    const scale = el.querySelector('.kg-wires')!.getBoundingClientRect().width / drawing.size.width
    const top = el.scrollTop / scale,
      left = el.scrollLeft / scale
    const right = left + el.clientWidth / scale,
      bottom = top + el.clientHeight / scale
    const inView = before.nodes.filter(
      (box) => box.x + box.width > left && box.x < right && box.y + box.height > top && box.y < bottom,
    )
    const anchor = inView.sort((a, b) => Math.abs(a.y - top) - Math.abs(b.y - top))[0]
    if (!anchor) return
    const next = drawing.nodes.find((box) => box.id === anchor.id)
    if (!next) return
    el.scrollBy((next.x - anchor.x + (next.width - anchor.width) / 2) * scale, (next.y - anchor.y) * scale)
  }, [drawing])
  useLayoutEffect(() => {
    if (!focus) center()
  }, [center, focus, narrow, compact, small])

  return (
    <>
      {goal && (
        <div className="chart-goal">
          <a href={href(reader, 'guide', section)}>
            {compact ? '' : t.goal + ' · '}
            {nodes.get(goal)!.title}
          </a>
          {needsStory && <span className="kg-check">{t.needsStory}</span>}
          {preview && (
            <span className="kg-check">
              {t.preview} · {historyLabel(t, progress, first!.root)}
            </span>
          )}
          {either && !compact && <span>{t.either}</span>}
          {next && (
            <a
              className="kg-plan"
              href={href(reader, 'chart', cards[next[0]]!.section, next[0])}
              onClick={() => {
                if (target === next[0]) center()
              }}
            >
              {compact
                ? t.next + ' #' + menuNumber(next[0]) + '.' + (next[1] + 1)
                : t.recommended + ' · ' + answerLabel(next, t, cards)}
            </a>
          )}
          {live?.eventDoneAt === 0 && <strong>{t.reached}</strong>}
          {!live && <span>{first ? t.rollback : t.unavailable}</span>}
        </div>
      )}
      {compact && <ForkNavigator reader={reader} target={target} center={center} />}
      <div
        ref={host}
        onWheel={reader.expand}
        onTouchStart={reader.expand}
        onKeyDown={reader.expand}
        onPointerDown={reader.expand}
        className="chart-host"
        data-narrow={narrow}
      >
        <DateIndex reader={reader} host={host} rows={drawing.nodes} target={target} center={center} />
        <FlowchartCanvas
          locateRequest={focus}
          {...drawing}
          currentId={target}
          locale={t.locale}
          readingHref={href(reader, 'read', section)}
          onSelect={open}
          hideReadingLink
          onReset={center}
        />
      </div>
    </>
  )
}
