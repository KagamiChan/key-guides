// @vitest-environment jsdom
import { act, createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { airTheme, kanonTheme } from '@key-guides/ui/theme'
import { storageKey, themeBootstrapScript, useHydratedStorage } from '@key-guides/web-kit/client'

let root: Root | undefined
afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  document.body.replaceChildren()
  delete document.documentElement.dataset.theme
})

test.each([airTheme, kanonTheme])('pre-paint script honors raw appearance and system mode for $site', (theme) => {
  const key = 'key-guide.' + theme.site + '.appearance.v1'
  expect(storageKey(theme.site, 'appearance')).toBe(key)
  const run = new Function(themeBootstrapScript(theme))
  localStorage.setItem(key, 'dark')
  run()
  expect(document.documentElement.dataset.theme).toBe('dark')
  localStorage.setItem(key, 'system')
  run()
  expect(document.documentElement.dataset.theme).toBeUndefined()
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error('denied')
  })
  expect(() => run()).not.toThrow()
})

test.each(['air', 'kanon'])(
  'hydrates %s without reading storage before mount and merges progress without writeback',
  async (game) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const key = storageKey(game, 'progress')
    expect(key).toBe('key-guide.' + game + '.progress.v1')
    const pin = storageKey(game, 'reading-pin')
    expect(pin).toBe('key-guide.' + game + '.reading-pin.v1')
    localStorage.setItem(key, '{"a":1}')
    localStorage.setItem(pin, 'chapter-1')
    const reads = vi.spyOn(Storage.prototype, 'getItem')
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    const frames: string[] = []
    const errors: unknown[] = []
    type Progress = Record<string, number>
    let latest!: ReturnType<typeof useHydratedStorage<Progress>>
    function View() {
      latest = useHydratedStorage<Progress>({
        key,
        initial: {},
        decode: JSON.parse,
        encode: JSON.stringify,
        merge: (local, remote) => ({ ...local, ...remote }),
      })
      const bookmark = useHydratedStorage<string | null>({
        key: pin,
        initial: null,
        decode: (raw) => raw,
        encode: (v) => v,
      })
      const line = JSON.stringify(latest.value) + ' ' + (bookmark.value ?? '-')
      frames.push(line)
      return createElement('span', null, line)
    }
    const host = document.createElement('div')
    document.body.appendChild(host)
    host.innerHTML = renderToString(createElement(View))
    expect(reads).not.toHaveBeenCalled()
    await act(async () => {
      root = hydrateRoot(host, createElement(View), { onRecoverableError: (error) => errors.push(error) })
    })
    expect(errors).toEqual([])
    expect(frames.slice(0, 2)).toEqual(['{} -', '{} -'])
    expect(host.textContent).toBe('{"a":1} chapter-1')
    function changed(key: string | null, newValue: string | null) {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: localStorage }))
    }
    await act(async () => {
      changed(key, '{"b":2}')
      changed(pin, 'chapter-2')
      changed('unrelated', 'invalid')
    })
    expect(host.textContent).toBe('{"a":1,"b":2} chapter-2')
    expect(writes).not.toHaveBeenCalled()
    localStorage.setItem(key, '{"c":3}')
    await act(async () => latest.update((previous) => ({ ...previous, d: 4 })))
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ a: 1, b: 2, c: 3, d: 4 })
    localStorage.setItem(key, 'broken')
    await act(async () => latest.update(() => ({})))
    expect(latest.error).toBe('invalid')
    expect(localStorage.getItem(key)).toBe('broken')
    await act(async () => changed(null, null))
    expect(host.textContent).toBe('{} -')
  },
)
