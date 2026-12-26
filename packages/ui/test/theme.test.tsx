import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  airTheme,
  kanonTheme,
  inverse,
  roles,
  parseAppearance,
  appearanceKey,
  themeBootstrap,
  themeCSS,
  rootTheme,
  saveAppearance,
  subscribeAppearance,
  ThemeHead,
} from '../src'

function luminance(hex: string) {
  function channel(index: number) {
    const c = parseInt(hex.slice(index, index + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}
function contrast(a: string, b: string, minimum = 4.5) {
  const x = luminance(a),
    y = luminance(b)
  expect((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), `${a} on ${b}`).toBeGreaterThanOrEqual(minimum)
}

describe.each([airTheme, kanonTheme])('$site', (theme) => {
  it.each(['light', 'dark'] as const)('%s meets WCAG 2.2 AA for text and graphics', (mode) => {
    const p = theme[mode]
    contrast(roles[mode].info[1], p['kg-menu-bg']!)
    const fields = [p['bg-page'], p['bg-surface'], p['bg-sidebar'], p['bg-canvas']]
    for (const bg of fields) {
      for (const ink of [p['ink-primary'], p['ink-muted'], p.primary]) contrast(ink, bg)
    }
    contrast(p['primary-foreground'], p.primary)
    expect(Object.keys(roles[mode])).toEqual(['info', 'plan', 'trap', 'check', 'neutral', 'return'])
    for (const [fill, ink] of Object.values(roles[mode])) {
      contrast(ink, fill)
      contrast(ink, p['bg-canvas'])
      fields.push(fill)
    }
    for (const bg of fields) {
      contrast(p['focus-ring'], bg, 3)
      contrast(p['chart-edge'], bg, 3)
    }
    for (const bg of [inverse.date, inverse.positive, inverse.negative]) {
      contrast(inverse.foreground, bg)
      contrast(inverse.accent, bg)
    }
    for (const [key, value] of Object.entries(p)) expect(themeCSS(theme)).toContain(`--${key}:${value};`)
  })

  it('emits media defaults and runs a classic bootstrap before critical CSS', () => {
    const html = renderToStaticMarkup(<ThemeHead theme={theme} />)
    expect(html.match(/name="theme-color"/g)).toHaveLength(2)
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('<style>'))
    expect(html).toContain(':root:not([data-theme])')
    expect(html).toContain(':root[data-theme="dark"]')
    expect(themeBootstrap(theme)).toContain(`key-guide.${theme.site}.appearance.v1`)
  })

  it.each(['light', 'dark', 'system', 'Dark', null, 'denied'])(
    'bootstraps %s and restores media colors on reset',
    (value) => {
      const { dataset, metas } = browser()
      const getItem = vi.fn(() => {
        if (value === 'denied') throw Error()
        return value
      })
      const removeItem = vi.fn()
      vi.stubGlobal('localStorage', { getItem, removeItem })
      new Function(themeBootstrap(theme))()
      expect(getItem).toHaveBeenCalledWith(appearanceKey(theme))
      const explicit = value === 'light' || value === 'dark' ? value : undefined
      expect(dataset).toEqual(explicit ? { theme: explicit } : {})
      expect(rootTheme()).toBe(explicit)
      expect(metas.map((m) => m.content)).toEqual([
        theme[explicit ?? 'light']['bg-page'],
        theme[explicit ?? 'dark']['bg-page'],
      ])
      saveAppearance(theme, 'system')
      expect(removeItem).toHaveBeenCalledWith(appearanceKey(theme))
      expect(dataset).toEqual({})
      expect(metas.map((m) => m.content)).toEqual([theme.light['bg-page'], theme.dark['bg-page']])
    },
  )
})

function browser() {
  const dataset = {}
  const metas = ['light', 'dark'].map((kgMode) => ({ dataset: { kgMode }, content: '' }))
  vi.stubGlobal('document', {
    documentElement: { dataset },
    querySelectorAll: () => metas,
    querySelector: (selector: string) => metas.find((meta) => selector.includes(meta.dataset.kgMode)),
  })
  return { dataset, metas }
}
afterEach(() => vi.unstubAllGlobals())

it('keeps in-memory overrides after denied writes and accepts only exact strings', () => {
  browser()
  const setItem = vi.fn(() => {
    throw Error()
  })
  vi.stubGlobal('localStorage', { setItem })
  saveAppearance(airTheme, 'dark')
  expect(setItem).toHaveBeenCalledWith(appearanceKey(airTheme), 'dark')
  expect(rootTheme()).toBe('dark')
  for (const value of [false, 'LIGHT', ' dark', '"dark"', null]) expect(parseAppearance(value)).toBe('system')
})

it('handles cross-tab changes, removal, clear, site isolation and cleanup', () => {
  browser()
  const target = new EventTarget()
  vi.stubGlobal('window', target)
  const update = vi.fn()
  const unsubscribe = subscribeAppearance(airTheme, update)
  const send = (key: string | null, newValue: string | null) =>
    target.dispatchEvent(Object.assign(new Event('storage'), { key, newValue }))
  send(appearanceKey(kanonTheme), 'dark')
  send(appearanceKey(airTheme), 'dark')
  expect(rootTheme()).toBe('dark')
  send(appearanceKey(airTheme), null)
  send(appearanceKey(airTheme), 'light')
  send(null, null)
  unsubscribe()
  send(appearanceKey(airTheme), 'dark')
  expect(rootTheme()).toBeUndefined()
  expect(update.mock.calls.flat()).toEqual(['dark', 'system', 'light', 'system'])
})
