import * as Dialog from '@radix-ui/react-dialog'
import { useRef, useState, type ReactNode } from 'react'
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
}: {
  title: string
  children: ReactNode
  locale: Lang
  close: () => void
  sheet?: boolean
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
          onOpenAutoFocus={() => {
            last.current = document.activeElement as HTMLElement
          }}
          onCloseAutoFocus={(e) => {
            if (last.current?.isConnected) {
              e.preventDefault()
              last.current.focus()
            }
          }}
          className={
            'kg-surface fixed z-50 overflow-auto shadow-xl ' +
            (sheet
              ? 'inset-y-0 right-0 w-full max-w-lg'
              : 'left-1/2 top-[10dvh] max-h-[80dvh] w-[94vw] max-w-xl -translate-x-1/2 rounded-2xl')
          }
        >
          <div className="kg-surface sticky top-0 z-10 flex items-center justify-between border-b p-4">
            <Dialog.Title className="font-semibold">{title}</Dialog.Title>
            <Dialog.Close className="kg-button" aria-label={m.ui_close({}, { locale })}>
              ×
            </Dialog.Close>
          </div>
          <div className="space-y-5 p-5">{children}</div>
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
  actions?: (id: string) => ReactNode
}) {
  const [stack, set] = useState({ ids: [id], at: 0 })
  const current = stack.ids[stack.at]
  const opts = { locale: guide.locale }
  function open(next: string) {
    onVisit?.(next)
    if (next !== current) set({ ids: [...stack.ids.slice(0, stack.at + 1), next], at: stack.at + 1 })
  }
  return (
    <Modal title={m.ui_detail({}, opts)} sheet close={close} {...opts}>
      <div className="flex flex-wrap gap-2">
        <button className="kg-button" disabled={!stack.at} onClick={() => set({ ...stack, at: stack.at - 1 })}>
          ← {m.ui_back({}, opts)}
        </button>
        <button
          className="kg-button"
          disabled={stack.at === stack.ids.length - 1}
          onClick={() => set({ ...stack, at: stack.at + 1 })}
        >
          {m.ui_forward({}, opts)} →
        </button>
        {locate && (
          <button
            className="kg-button"
            onClick={() => {
              close()
              locate(current)
            }}
          >
            {m.ui_locate({}, opts)}
          </button>
        )}
      </div>
      <div aria-live="polite" key={current}>
        <NodeDetailPanel guide={guide} node={guide.nodes.get(current)!} open={open} />
      </div>
      {actions?.(current)}
    </Modal>
  )
}
