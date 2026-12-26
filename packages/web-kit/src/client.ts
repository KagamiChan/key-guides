import { useEffect, useEffectEvent, useState } from 'react'
export {
  themeBootstrap as themeBootstrapScript,
  ThemeHead,
  applyAppearance,
  parseAppearance,
} from '@key-guides/ui/theme'

export function storageKey(game: string, kind: 'progress' | 'reading-pin' | 'appearance') {
  return `key-guide.${game}.${kind}.v1`
}

interface StorageOptions<T> {
  key: string
  initial: T
  decode: (raw: string) => T
  encode: (value: T) => string | null
  merge?: (current: T, incoming: T) => T
}

interface Snapshot<T> {
  key: string
  value: T
  hydrated: boolean
  error: 'invalid' | 'storage' | null
}

/** Decoders belong to the app. Mounting and remote updates never write data back. */
export function useHydratedStorage<T>({ key, initial, decode, encode, merge }: StorageOptions<T>) {
  const empty: Snapshot<T> = { key, value: initial, hydrated: false, error: null }
  const [state, setState] = useState(empty)
  const current = state.key === key ? state : empty

  function read(raw: string | null): Snapshot<T> {
    try {
      return { key, value: raw === null ? initial : decode(raw), hydrated: true, error: null }
    } catch {
      return { key, value: initial, hydrated: true, error: 'invalid' }
    }
  }

  const sync = useEffectEvent((event?: StorageEvent) => {
    let incoming: Snapshot<T>
    try {
      if (event?.storageArea && event.storageArea !== window.localStorage) return
      incoming = read(event ? event.newValue : window.localStorage.getItem(key))
    } catch {
      incoming = { ...empty, hydrated: true, error: 'storage' }
    }
    setState((previous) => {
      if (!event || event.newValue === null || previous.key !== key || !merge || incoming.error) return incoming
      return { ...incoming, value: merge(previous.value, incoming.value) }
    })
  })

  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === key || event.key === null) sync(event)
    }
    window.addEventListener('storage', changed)
    sync()
    return () => window.removeEventListener('storage', changed)
  }, [key])

  function update(change: (latest: T) => T) {
    let latest: Snapshot<T>
    try {
      latest = read(window.localStorage.getItem(key))
    } catch {
      latest = { ...current, error: 'storage' }
    }
    // Preserve malformed saves until the user explicitly clears them.
    if (latest.error === 'invalid') {
      setState(latest)
      return
    }
    const base =
      current.error === 'storage' || latest.error
        ? current.value
        : merge
          ? merge(current.value, latest.value)
          : latest.value
    const value = change(base)
    const raw = encode(value)
    try {
      if (raw === null) window.localStorage.removeItem(key)
      else window.localStorage.setItem(key, raw)
      setState({ key, value, hydrated: true, error: null })
    } catch {
      setState({ key, value, hydrated: true, error: 'storage' })
    }
  }
  return { ...current, update }
}
