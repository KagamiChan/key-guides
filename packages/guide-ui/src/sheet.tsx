import * as Dialog from '@radix-ui/react-dialog'
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Lang } from '@key-guides/core'
import { m } from '@key-guides/web-kit/i18n'
import { NodeDetailPanel } from './nodes.tsx'
import type { Guide } from './model.ts'

export function Modal({
  title,
  children,
  locale,
  close,
  sheet = false,
  initialFocus,
  toolbar,
  afterClose,
  redirect,
}: {
  title: string
  children: ReactNode
  locale: Lang
  close: () => void
  sheet?: boolean
  initialFocus?: RefObject<HTMLElement | null>
  toolbar?: ReactNode
  afterClose?: () => void
  redirect?: RefObject<(() => void) | null>
}) {
  const last = useRef<HTMLElement | null>(null)
  return (
    <Dialog.Root
      open
      onOpenChange={(value) => {
        if (!value) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            last.current = document.activeElement as HTMLElement
            if (initialFocus?.current) {
              event.preventDefault()
              initialFocus.current.focus()
            }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            if (redirect?.current) redirect.current()
            else {
              if (last.current?.isConnected) last.current.focus()
              afterClose?.()
            }
          }}
          className={
            'kg-surface fixed z-50 flex flex-col shadow-xl ' +
            (sheet
              ? 'inset-y-0 right-0 w-full max-w-lg'
              : 'left-1/2 top-[10dvh] max-h-[80dvh] w-[94vw] max-w-xl -translate-x-1/2 rounded-2xl')
          }
        >
          <div className="kg-surface shrink-0 flex items-center justify-between border-b p-4">
            <Dialog.Title className="font-semibold">{title}</Dialog.Title>
            <Dialog.Close className="kg-button" aria-label={m.ui_close({}, { locale })}>
              ×
            </Dialog.Close>
          </div>
          {toolbar}
          <div className="min-h-0 space-y-5 overflow-auto overscroll-contain scroll-py-3 p-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function SideSheet({
  guide,
  id,
  close,
  locate,
  actions,
  onVisit,
}: {
  guide: Guide
  id: string
  close: () => void
  locate?: (id: string) => void
  onVisit?: (id: string) => void
  actions?: (id: string, leave: (action: () => void) => void) => ReactNode
}) {
  type Entry = { id: string; scroll?: number; focus?: number; expanded?: number[] }
  const [stack, set] = useState<{ entries: Entry[]; at: number }>({ entries: [{ id }], at: 0 })
  const entry = stack.entries[stack.at]
  const current = entry.id
  const article = useRef<HTMLDivElement>(null)
  const lastControl = useRef<Element | null>(null)
  const redirect = useRef<(() => void) | null>(null)
  const opts = { locale: guide.locale }
  function leave(action: () => void) {
    redirect.current = action
    close()
  }
  function move(at: number, next?: string) {
    const el = article.current!
    const entries = stack.entries.slice(0, next ? at : undefined)
    entries[stack.at] = {
      id: current,
      scroll: el.parentElement!.scrollTop,
      focus: [...el.querySelectorAll('a, summary')].indexOf(lastControl.current!),
      expanded: [...el.querySelectorAll('details')].flatMap((d, i) => (d.open ? [i] : [])),
    }
    if (next) entries.push({ id: next })
    set({ entries, at })
  }
  function open(next: string) {
    onVisit?.(next)
    if (next !== current) move(stack.at + 1, next)
  }
  useLayoutEffect(() => {
    const el = article.current
    if (!el || (stack.at === 0 && entry.scroll === undefined)) return
    const details = el.querySelectorAll('details')
    for (const index of entry.expanded ?? []) if (details[index]) details[index].open = true
    const target = el.querySelectorAll<HTMLElement>('a, summary')[entry.focus ?? -1] ?? el.querySelector('h2')
    el.parentElement!.scrollTop = entry.scroll ?? 0
    target?.focus({ preventScroll: true })
  }, [entry, stack.at])
  const toolbar = (
    <div className="flex flex-wrap gap-2 border-b p-3">
      <button className="kg-button" disabled={!stack.at} onClick={() => move(stack.at - 1)}>
        ← {m.ui_back({}, opts)}
      </button>
      <button className="kg-button" disabled={stack.at === stack.entries.length - 1} onClick={() => move(stack.at + 1)}>
        {m.ui_forward({}, opts)} →
      </button>
      {locate && (
        <button className="kg-button" onClick={() => leave(() => locate(current))}>
          {m.ui_locate({}, opts)}
        </button>
      )}
    </div>
  )
  return (
    <Modal title={m.ui_detail({}, opts)} sheet close={close} toolbar={toolbar} redirect={redirect} {...opts}>
      <div
        ref={article}
        onFocusCapture={(e) => {
          lastControl.current = e.target
        }}
        aria-live="polite"
        key={current}
      >
        <NodeDetailPanel guide={guide} node={guide.nodes.get(current)!} open={open} />
      </div>
      {actions?.(current, leave)}
    </Modal>
  )
}
