import { createRootRoute, HeadContent, Scripts, useLocation } from '@tanstack/react-router'
import { ThemeHead } from '@key-guides/web-kit/client'
import { plexSansUrl } from '@key-guides/web-kit/fonts'
import { DEFAULT_LANG, LANG_KEY, languageFromPath, loadUi, m } from '@key-guides/web-kit/i18n'
import { coastTheme } from '../theme'
import '../style.css'
export const Route = createRootRoute({
  beforeLoad: async ({ location }) => {
    await loadUi(languageFromPath(location.pathname) ?? DEFAULT_LANG)
  },
  head: () => ({
    meta: [{ charSet: 'utf-8' }, { name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    links: [
      { rel: 'stylesheet', href: plexSansUrl },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
  }),
  shellComponent: Document,
  notFoundComponent: () => <Message missing />,
  errorComponent: () => <Message />,
})
function useLanguage() {
  return useLocation({ select: (loc) => languageFromPath(loc.pathname) ?? DEFAULT_LANG })
}
function Message({ missing = false }: { missing?: boolean }) {
  const locale = useLanguage()
  const home = '/' + LANG_KEY[locale] + '/'
  const title = missing ? m.ui_root_missing({}, { locale }) : m.ui_root_error({}, { locale })
  return (
    <main className="wrap panel" role="alert">
      <title>{title} · AIR</title>
      <h1>
        {missing ? '404 · ' : ''}
        {title}
      </h1>
      <div className="actions">
        <a href={home}>{m.ui_root_home({}, { locale })}</a>
        <a href={home + 'guide/intro'}>{m.ui_root_guide({}, { locale })}</a>
      </div>
    </main>
  )
}
function Document({ children }: { children: React.ReactNode }) {
  return (
    <html lang={useLanguage()} suppressHydrationWarning>
      <head>
        <ThemeHead theme={coastTheme} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
