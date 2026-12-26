import { isValidElement, useContext, useEffectEvent, useId, useLayoutEffect, useRef } from 'react'
import { cva } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bookmark,
  Calendar,
  Check,
  ChevronRight,
  Circle,
  CornerDownRight,
  Diamond,
  Flag,
  GitBranch,
  KeyRound,
  Minus,
  RotateCcw,
  Route,
  Sparkles,
  StickyNote,
  TriangleAlert,
  X,
} from 'lucide-react'
import type {
  Badge,
  Destination,
  FlowchartNodeCardProps,
  GuideNode,
  Locale,
  NodeDetailProps,
  NodeDetailSheetProps,
  NodeKind,
  SheetHistory,
  SkipCauseSectionProps,
} from './types'
import { messages } from './messages'
import { translate } from './guidebook'
import { SetInspectedNode } from './inspection'
import { ReadingPinButton } from './reading'

const kindIcons = {
  'choice-menu': GitBranch,
  'choice-option': ChevronRight,
  condition: Diamond,
  'condition-branch': CornerDownRight,
  ending: Flag,
  event: Sparkles,
}
const badges = {
  required: [KeyRound, 'plan'],
  free: [Circle, 'plan'],
  selectedPath: [Route, 'plan'],
  trap: [TriangleAlert, 'trap'],
  risk: [TriangleAlert, 'trap'],
  return: [RotateCcw, 'return'],
  visited: [Check, 'neutral'],
  met: [BadgeCheck, 'check'],
  skipped: [Minus, 'neutral'],
  unknown: [Circle, 'neutral'],
} as const

const card = cva('kg-node', {
  variants: {
    kind: {
      'choice-menu': 'kg-info',
      'choice-option': 'kg-option',
      condition: 'kg-check',
      'condition-branch': 'kg-check',
      ending: 'kg-inverse',
      event: 'kg-neutral',
    },
  },
})

export function NodeBadges({ values, locale }: { values: readonly Badge[]; locale: Locale }) {
  return values.map((value) => {
    const [Icon, role] = badges[value]
    return (
      <span className={`kg-badge kg-${role}`} data-badge={value} key={value}>
        <Icon aria-hidden size={13} />
        {messages[locale][value]}
      </span>
    )
  })
}

export function nodeTitle(node: GuideNode) {
  return node.kind === 'choice-option' ? `${node.index + 1}. ${node.title}` : node.title
}

function numberedText(text: string) {
  return text.split(/(#\d+(?:\.\d+)?|\b\d{2}-\d{2}\b)/).map((part, i) =>
    i % 2 ? (
      <span className="kg-number" key={i}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}

export function NodeSwatch({ kind, locale }: { kind: NodeKind; locale: Locale }) {
  const Icon = kindIcons[kind]
  return (
    <span className={card({ kind })} data-kind={kind} data-tone={kind === 'ending' ? 'date' : undefined}>
      <span className="kg-node-label">
        <Icon size={16} aria-hidden strokeDasharray={kind === 'condition' ? '4 3' : undefined} />
        {messages[locale][kind]}
      </span>
    </span>
  )
}

export function FlowchartNodeCard({
  node,
  current,
  inspected,
  width,
  locale,
  onSelect,
  className,
  hasSavePoint = node.hasSavePoint,
}: FlowchartNodeCardProps) {
  const t = messages[locale]
  const date = node.kind === 'event' && node.date
  const tone = node.kind === 'ending' ? (node.tone ?? 'date') : date ? 'date' : undefined
  const Icon = date ? Calendar : kindIcons[node.kind]
  const values = node.badges ?? []
  const title = nodeTitle(node)
  const address = node.kind === 'choice-menu' ? title.match(/^#\d+(?:\s*·\s*\d{2}-\d{2})?\s+/)?.[0] : undefined
  const path = values.includes('trap') ? 'trap' : values.some((b) => badges[b][1] === 'plan') ? 'plan' : undefined
  return (
    <button
      type="button"
      lang={locale}
      className={twMerge(clsx(card({ kind: node.kind }), date && 'kg-inverse', className))}
      data-kind={node.kind}
      data-tone={tone}
      data-path={path}
      data-node={node.id}
      data-inspected={inspected ? '' : undefined}
      style={{ width }}
      aria-current={current ? 'location' : undefined}
      onAnimationEnd={(event) => event.currentTarget.removeAttribute('data-located')}
      onClick={() => onSelect(node.id)}
    >
      <span className="kg-node-label">
        <Icon size={18} aria-hidden strokeDasharray={node.kind === 'condition' ? '4 3' : undefined} />
        <span className="kg-sr">{t[node.kind]} </span>
        {current && <span className="kg-sr">{t.current} </span>}
        {address && <span className="kg-address">{numberedText(address)}</span>}
        {!address && <span className="kg-node-title">{numberedText(title)}</span>}
        {hasSavePoint && <Bookmark size={16} aria-label={t.savePoint} role="img" />}
        {node.note && <StickyNote className="kg-note-cue" size={14} aria-label={t.note} role="img" />}
      </span>
      {address && <span className="kg-node-title">{numberedText(title.slice(address.length))}</span>}
      {values.length > 0 && (
        <span className="kg-row">
          <NodeBadges values={values} locale={locale} />
        </span>
      )}
    </button>
  )
}

function DetailBody({ node, locale, onSelect }: NodeDetailProps) {
  const t = messages[locale]
  function link(target: Destination, index?: number) {
    return (
      <button type="button" className="kg-link" onClick={() => onSelect(target.id)}>
        {index !== undefined && `${index + 1}. `}
        {target.label}
      </button>
    )
  }
  function links(items: readonly Destination[]) {
    return (
      <ul>
        {items.map((item) => (
          <li key={item.id}>{link(item)}</li>
        ))}
      </ul>
    )
  }
  switch (node.kind) {
    case 'choice-menu':
      return (
        <ol className="kg-options">
          {node.options.map((item) => (
            <li key={item.index} value={item.index + 1}>
              {link(item, item.index)}
            </li>
          ))}
        </ol>
      )
    case 'choice-option':
      return (
        <>
          <h4>{t['choice-menu']}</h4>
          {link(node.menu)}
          {!!node.impacts?.length && (
            <>
              <h4>{t.impacts}</h4>
              {links(node.impacts)}
            </>
          )}
        </>
      )
    case 'condition':
      return (
        <>
          <h4>{t.basis}</h4>
          <ul>
            {node.checks.map((check, i) => (
              <li key={i}>{check}</li>
            ))}
          </ul>
          <h4>{t.automatic}</h4>
          <p>{node.result}</p>
          {links(node.branches)}
        </>
      )
    case 'condition-branch':
      return (
        <>
          <h4>{t.condition}</h4>
          {link(node.condition)}
          <h4>{t.automatic}</h4>
          <p>{node.result}</p>
        </>
      )
    case 'ending':
      return <p>{node.summary}</p>
    case 'event':
      return (
        <>
          <p>{node.description}</p>
          {node.next && (
            <>
              <h4>{t.next}</h4>
              {link(node.next)}
            </>
          )}
        </>
      )
  }
}

export function SkipCauseSection({ skipCause, locale, onSelect, nodes }: SkipCauseSectionProps) {
  const heading = useId()
  const text = translate(locale)
  return (
    <section className="kg-skip-cause" lang={locale} aria-labelledby={heading}>
      <h4 id={heading}>{messages[locale].whySkipped}</h4>
      <p>{text(skipCause.symptom)}</p>
      <p>{text(skipCause.cause)}</p>
      <div className="kg-row">
        {skipCause.refs.map(({ menu, pick, label }) => {
          const id = pick === undefined ? menu : `${menu}/${pick}`
          const title = nodes?.get(menu)?.title
          const number = title?.match(/^#\d+/)?.[0]
          const context = number && pick !== undefined ? `${number}.${pick + 1}` : (number ?? title)
          const destination = text(label)
          const numbered = number && destination.split(/\s/, 1)[0] === context
          return (
            <button type="button" className="kg-chip" key={id} onClick={() => onSelect(id)}>
              <RotateCcw size={14} aria-hidden />
              <span>
                {context && !numbered && `${context} · `}
                {destination}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function NodeDetail(props: NodeDetailProps) {
  const { node, locale, skipCause = node.skipCause } = props
  const { note } = node
  const t = messages[locale]
  return (
    <article lang={locale} className="kg-detail">
      <div className="kg-eyebrow">
        {t[node.kind]} · {node.chapter}
      </div>
      <h3>{numberedText(nodeTitle(node))}</h3>
      {node.badges && (
        <div className="kg-row">
          <NodeBadges values={node.badges} locale={locale} />
        </div>
      )}
      <DetailBody {...props} />
      {note && (
        <section>
          <h4>
            {t.note}
            {note.title && ` · ${note.title}`}
          </h4>
          <p className="kg-plan">{note.outcome}</p>
          {note.hint && <p className="kg-info">{note.hint}</p>}
          {note.background && <p>{note.background}</p>}
          {note.caution && (
            <p className="kg-check">
              <strong>{t.caution}</strong> · {note.caution}
            </p>
          )}
        </section>
      )}
      {skipCause && (
        <SkipCauseSection skipCause={skipCause} nodes={props.nodes} locale={locale} onSelect={props.onSelect} />
      )}
    </article>
  )
}

export function pushHistory(history: SheetHistory, id: string): SheetHistory {
  if (history.entries[history.index] === id) return history
  return { entries: [...history.entries.slice(0, history.index + 1), id], index: history.index + 1 }
}

// Some hosts render the actions beside the sheet, including inside a native
// dialog. Keep both regions in the same keyboard and accessibility boundary.
function trapSheet(boundary: HTMLElement, label: string) {
  const inert: HTMLElement[] = []
  if (!(boundary instanceof HTMLDialogElement)) {
    boundary.setAttribute('role', 'dialog')
    boundary.setAttribute('aria-modal', 'true')
    boundary.setAttribute('aria-labelledby', label)
    for (let child = boundary; child.parentElement; child = child.parentElement) {
      for (const sibling of child.parentElement.children) {
        if (sibling !== child && sibling instanceof HTMLElement && !sibling.inert) {
          sibling.inert = true
          inert.push(sibling)
        }
      }
      if (child.parentElement === document.body) break
    }
  }
  function cycle(event: KeyboardEvent) {
    if (event.key !== 'Tab') return
    const controls = [
      ...boundary.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]'),
    ].filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length)
    const first = controls[0],
      last = controls.at(-1)
    const active = document.activeElement!
    const atStart = first && !(first.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING)
    const atEnd = last && !(last.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING)
    if (event.shiftKey ? atStart : atEnd) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target?.focus()
    }
  }
  boundary.addEventListener('keydown', cycle)
  return () => {
    boundary.removeEventListener('keydown', cycle)
    for (const el of inert) el.inert = false
    if (!(boundary instanceof HTMLDialogElement)) {
      boundary.removeAttribute('role')
      boundary.removeAttribute('aria-modal')
      boundary.removeAttribute('aria-labelledby')
    }
  }
}

export function NodeDetailSheet({
  nodes,
  history,
  onHistoryChange,
  onClose,
  locale,
  footer,
  pin,
}: NodeDetailSheetProps) {
  const t = messages[locale]
  const { entries, index } = history
  const node = nodes.get(entries[index]!)
  const body = useRef<HTMLDivElement>(null)
  const label = useId()
  const setInspected = useContext(SetInspectedNode)
  const close = useEffectEvent(onClose)
  const open = !!node
  // Hosts with a separate action bar supply supplementary content as the footer.
  const supplementary = isValidElement<{ className?: string }>(footer) && footer.props.className === 'sheet-more'
  useLayoutEffect(() => {
    if (!open) return
    const sheet = body.current!.parentElement!
    const boundary =
      sheet.closest('dialog') ?? (sheet.nextElementSibling?.matches('.sheet-actions') ? sheet.parentElement! : sheet)
    const previous = document.activeElement
    const mobile = matchMedia('(max-width: 760px)')
    let release: (() => void) | undefined
    function update() {
      release?.()
      release = mobile.matches ? trapSheet(boundary, label) : undefined
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault()
        close()
      }
    }
    update()
    mobile.addEventListener('change', update)
    boundary.addEventListener('keydown', escape)
    return () => {
      release?.()
      mobile.removeEventListener('change', update)
      boundary.removeEventListener('keydown', escape)
      if (previous instanceof HTMLElement && boundary.contains(document.activeElement))
        previous.focus({ preventScroll: true })
    }
  }, [open, label])
  useLayoutEffect(() => {
    setInspected?.(node?.id)
    if (body.current) {
      body.current.scrollTop = 0
      body.current.focus()
    }
    return () => setInspected?.(undefined)
  }, [node?.id, setInspected])
  if (!node) return null
  return (
    <aside className="kg-sheet" lang={locale} aria-label={nodeTitle(node)}>
      <div className="kg-row">
        <button
          type="button"
          disabled={index === 0}
          aria-label={t.back}
          onClick={() => onHistoryChange({ entries, index: index - 1 })}
        >
          <ArrowLeft />
        </button>
        <button
          type="button"
          disabled={index === entries.length - 1}
          aria-label={t.forward}
          onClick={() => onHistoryChange({ entries, index: index + 1 })}
        >
          <ArrowRight />
        </button>
        {pin && <ReadingPinButton pin={pin} locale={locale} id={node.id} label={nodeTitle(node)} />}
        <button className="kg-close" type="button" aria-label={t.close} onClick={onClose}>
          <X />
        </button>
      </div>
      <div id={label} tabIndex={-1} ref={body} role="region" aria-label={nodeTitle(node)}>
        <NodeDetail
          node={node}
          nodes={nodes}
          locale={locale}
          onSelect={(id) => onHistoryChange(pushHistory(history, id))}
        />
        {supplementary && footer}
      </div>
      {!supplementary && footer && <footer>{footer}</footer>}
    </aside>
  )
}
