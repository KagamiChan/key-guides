import { Bookmark, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { translate } from './guidebook'
import type { GuideNode, Localized, ReadingPin } from './types'

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function useReadingPin(key: string): ReadingPin {
  const [id, setId] = useState(() => read(key))
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        setId(read(key))
        setFailed(false)
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])
  function set(next: string | null) {
    try {
      if (next === null) localStorage.removeItem(key)
      else localStorage.setItem(key, next)
      setFailed(false)
    } catch {
      setFailed(true)
    }
    setId(next)
  }
  return { id, set, failed }
}

export function ReadingPinButton({
  pin,
  locale,
  id,
  label,
}: Localized & {
  pin: ReadingPin
  id: string
  label: string
}) {
  const t = translate(locale)
  const active = pin.id === id
  const action = active ? t(['移除书签', 'Unpin', 'しおりを外す']) : t(['添加书签', 'Pin for reading', 'しおりを挟む'])
  return (
    <button
      type="button"
      className="kg-pin"
      aria-pressed={active}
      title={action}
      aria-label={action + ' · ' + label}
      onClick={() => pin.set(active ? null : id)}
    >
      <Bookmark aria-hidden size={18} fill={active ? 'currentColor' : 'none'} />
    </button>
  )
}

export function ResumeReading({
  locale,
  pin,
  nodes,
  onResume,
}: Localized & {
  pin: ReadingPin
  nodes: ReadonlyMap<string, GuideNode>
  onResume: (id: string) => void
}) {
  const t = translate(locale)
  const node = pin.id ? nodes.get(pin.id) : undefined
  const [target, setTarget] = useState<{ id: string }>()
  // Focus after the host has switched sections, even on repeated jumps in the same chapter.
  useLayoutEffect(() => {
    if (!target) return
    const link = document.querySelector<HTMLElement>(`[data-reading-id="${CSS.escape(target.id)}"]`)
    link?.focus({ preventScroll: true })
    link?.scrollIntoView({ block: 'center' })
  }, [target])
  const clear = t(['清除书签', 'Clear pin', 'しおりを削除'])
  const title = node?.kind === 'choice-option' ? `${node.index + 1}. ${node.title} · ${node.menu.label}` : node?.title
  return (
    <>
      {node && (
        <div className="kg-resume">
          <button
            type="button"
            onClick={() => {
              onResume(node.id)
              setTarget({ id: node.id })
            }}
          >
            <Bookmark aria-hidden size={17} fill="currentColor" />
            <strong>{t(['继续阅读', 'Resume reading', '続きから読む'])}</strong>
            <span>
              {title} · {node.chapter}
            </span>
          </button>
          <button type="button" title={clear} aria-label={clear} onClick={() => pin.set(null)}>
            <X aria-hidden size={18} />
          </button>
        </div>
      )}
      {pin.failed && (
        <p role="alert">
          {t(['书签更改仅在本页有效。', 'Pin changes last until reload.', 'しおりの変更は再読み込みまで有効です。'])}
        </p>
      )}
    </>
  )
}
