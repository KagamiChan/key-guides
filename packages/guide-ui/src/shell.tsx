import { useEffect, useState, type ReactNode } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { LANGS, LANG_KEY, type Lang, type PublicationManifest } from '@key-guides/core'
import { LANGUAGE_LABELS, m } from '@key-guides/web-kit/i18n'
export function SiteShell({
  manifest,
  locale,
  path,
  children,
  motif,
  tools,
}: {
  manifest: PublicationManifest
  locale: Lang
  path: string
  children: ReactNode
  motif: 'sky' | 'winter'
  tools?: ReactNode
}) {
  const key = LANG_KEY[locale]
  const [dark, set] = useState<boolean>()
  useEffect(() => set(document.documentElement.dataset.theme === 'dark'), [])
  function toggle() {
    const root = document.documentElement
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    root.dataset.theme = theme
    set(theme === 'dark')
    try {
      localStorage.setItem('theme', theme)
    } catch {
      /* The in-memory theme still applies. */
    }
  }
  return (
    <div data-motif={motif} className="min-h-dvh">
      <header className="kg-surface border-b">
        <nav
          aria-label={m.ui_site({}, { locale })}
          className="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-2 p-3 sm:px-6"
        >
          <a className="mr-auto text-2xl font-light tracking-[.18em]" href={'/' + key + '/'}>
            {manifest.game}
          </a>
          <Popover.Root>
            <Popover.Trigger className="kg-button">{m.ui_navigation({}, { locale })} ▾</Popover.Trigger>
            <Popover.Content className="kg-surface z-30 grid gap-1 rounded-xl border p-3 shadow-lg" sideOffset={8}>
              {manifest.sections.map((s) => (
                <a className="kg-button" href={'/' + key + '/guide/' + s.id} key={s.id}>
                  {s.label[key]}
                </a>
              ))}
            </Popover.Content>
          </Popover.Root>
          <select
            className="kg-button"
            aria-label={m.ui_language({}, { locale })}
            value={locale}
            onChange={(e) => {
              const url = new URL(location.href)
              url.pathname = '/' + LANG_KEY[e.target.value as Lang] + path
              location.href = url.href
            }}
          >
            {LANGS.map((lang) => (
              <option value={lang} key={lang}>
                {LANGUAGE_LABELS[lang]}
              </option>
            ))}
          </select>
          <button className="kg-button" aria-label={m.ui_theme({}, { locale })} aria-pressed={dark} onClick={toggle}>
            ◐
          </button>
          {tools}
        </nav>
      </header>
      <main className="mx-auto max-w-screen-2xl p-3 sm:p-6">{children}</main>
    </div>
  )
}
export function EditorialShell({ children, title }: { children: ReactNode; title: string }) {
  return (
    <article className="kg-article mx-auto max-w-2xl space-y-5 py-12 text-lg leading-8">
      <h1 className="text-4xl font-light">{title}</h1>
      {children}
    </article>
  )
}
