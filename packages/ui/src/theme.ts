import { createElement, Fragment } from 'react'
import type { Appearance, Theme } from './types'

export const airTheme: Theme = {
  site: 'air',
  light: {
    'bg-page': '#f4fcff',
    'bg-surface': '#ffffff',
    'bg-sidebar': '#e9f7fb',
    'bg-canvas': '#ecf8ff',
    'kg-menu-bg': '#e1f4fa',
    'ink-primary': '#102f42',
    'ink-muted': '#426278',
    primary: '#006995',
    'primary-foreground': '#ffffff',
    'focus-ring': '#006c68',
    'chart-edge': '#507588',
  },
  dark: {
    'bg-page': '#061826',
    'bg-surface': '#0e2b40',
    'bg-sidebar': '#0b2236',
    'bg-canvas': '#081e30',
    'kg-menu-bg': '#13384d',
    'ink-primary': '#e5f8ff',
    'ink-muted': '#a7cadb',
    primary: '#68d4ff',
    'primary-foreground': '#052337',
    'focus-ring': '#65e3d3',
    'chart-edge': '#80afc3',
  },
}
export const kanonTheme: Theme = {
  site: 'kanon',
  light: {
    'bg-page': '#f7f9ff',
    'bg-surface': '#ffffff',
    'bg-sidebar': '#eff2fb',
    'bg-canvas': '#f2f5fc',
    'kg-menu-bg': '#e9edfa',
    'ink-primary': '#222944',
    'ink-muted': '#535f7b',
    primary: '#3e538f',
    'primary-foreground': '#ffffff',
    'focus-ring': '#934809',
    'chart-edge': '#636e8c',
  },
  dark: {
    'bg-page': '#13172a',
    'bg-surface': '#202841',
    'bg-sidebar': '#1a2036',
    'bg-canvas': '#161d33',
    'kg-menu-bg': '#253654',
    'ink-primary': '#f1f3ff',
    'ink-muted': '#bdc7e5',
    primary: '#adc5ff',
    'primary-foreground': '#141d38',
    'focus-ring': '#ffc780',
    'chart-edge': '#959fc3',
  },
}

export const roles = {
  light: {
    info: ['#e8f3ff', '#1b5286'],
    plan: ['#e6f5ec', '#1d5a3b'],
    trap: ['#fcebf0', '#91394b'],
    check: ['#fff6dc', '#754911'],
    neutral: ['#eef3f7', '#455973'],
    return: ['#f1ecff', '#573b89'],
  },
  dark: {
    info: ['#193952', '#b7e1ff'],
    plan: ['#123e35', '#9ff0c7'],
    trap: ['#482331', '#ffbdca'],
    check: ['#40321c', '#ffdb91'],
    neutral: ['#293649', '#c4d4e7'],
    return: ['#362a52', '#ddc9ff'],
  },
} as const

export const inverse = {
  date: '#28547d',
  positive: '#256b5b',
  negative: '#7c3548',
  foreground: '#ffffff',
  accent: '#ffdb91',
} as const

const modes = ['light', 'dark'] as const
export function themeCSS(theme: Theme) {
  const [light, dark] = modes.map((mode) => {
    const tokens = Object.entries(theme[mode]).map(([name, value]) => `--${name}:${value};`)
    tokens.push(
      mode === 'light' ? '--kg-mark:#ffe6ab;--kg-mark-ink:#49391f;' : '--kg-mark:#49391f;--kg-mark-ink:#ffdea0;',
    )
    for (const [name, [fill, ink]] of Object.entries(roles[mode])) {
      tokens.push(`--${name}:${fill};--${name}-foreground:${ink};`)
    }
    return `{color-scheme:${mode};${tokens.join('')}}`
  })
  return (
    `:root{background:var(--bg-page);color:var(--ink-primary)}:root${light}` +
    `:root[data-theme="dark"]${dark}@media(prefers-color-scheme:dark){:root:not([data-theme])${dark}}` +
    `.kg-inverse{--inverse-foreground:${inverse.foreground};--inverse-accent:${inverse.accent}}` +
    (['date', 'positive', 'negative'] as const)
      .map((tone) => `.kg-inverse[data-tone="${tone}"]{--inverse:${inverse[tone]}}`)
      .join('')
  )
}

export function appearanceKey(theme: Theme) {
  return `key-guide.${theme.site}.appearance.v1`
}

export function parseAppearance(value: unknown): Appearance {
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function rootTheme() {
  const value = typeof document === 'undefined' ? 'system' : parseAppearance(document.documentElement.dataset.theme)
  return value === 'system' ? undefined : value
}

export function themeBootstrap(theme: Theme) {
  const key = JSON.stringify(appearanceKey(theme)).replaceAll('<', '\\u003c')
  const colors = JSON.stringify({ light: theme.light['bg-page'], dark: theme.dark['bg-page'] })
  return `(()=>{let t;try{t=localStorage.getItem(${key})}catch{}const r=document.documentElement.dataset,c=${colors};if(t==="light"||t==="dark")r.theme=t;else delete r.theme;document.querySelectorAll('meta[data-kg-mode]').forEach(m=>m.content=c[r.theme||m.dataset.kgMode])})()`
}

/** Render in the first head chunk, before the application stylesheet. */
export function ThemeHead({ theme, nonce }: { theme: Theme; nonce?: string }) {
  const current = rootTheme()
  return createElement(
    Fragment,
    null,
    createElement('meta', { name: 'color-scheme', content: 'light dark' }),
    ...modes.map((mode) =>
      createElement('meta', {
        key: mode,
        name: 'theme-color',
        'data-kg-mode': mode,
        media: `(prefers-color-scheme: ${mode})`,
        content: theme[current ?? mode]['bg-page'],
      }),
    ),
    createElement('script', { nonce, dangerouslySetInnerHTML: { __html: themeBootstrap(theme) } }),
    createElement('style', { nonce }, themeCSS(theme)),
  )
}

export function applyAppearance(theme: Theme, value: Appearance) {
  const root = document.documentElement
  if (value === 'system') delete root.dataset.theme
  else root.dataset.theme = value
  for (const mode of modes) {
    const meta = document.querySelector<HTMLMetaElement>(`meta[data-kg-mode="${mode}"]`)
    if (meta) meta.content = theme[value === 'system' ? mode : value]['bg-page']
  }
}

export function saveAppearance(theme: Theme, value: Appearance) {
  applyAppearance(theme, value)
  try {
    if (value === 'system') localStorage.removeItem(appearanceKey(theme))
    else localStorage.setItem(appearanceKey(theme), value)
  } catch {
    // The DOM remains the source of truth when persistence is denied.
  }
}

export function subscribeAppearance(theme: Theme, update: (value: Appearance) => void) {
  function changed(event: StorageEvent) {
    if (event.key !== null && event.key !== appearanceKey(theme)) return
    if (event.storageArea && event.storageArea !== localStorage) return
    const value = parseAppearance(event.newValue)
    applyAppearance(theme, value)
    update(value)
  }
  window.addEventListener('storage', changed)
  return () => window.removeEventListener('storage', changed)
}
