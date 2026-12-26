import { HeadContent, Scripts, notFound, Outlet, useRouterState } from '@tanstack/react-router'
import { LANG_KEY, DEFAULT_LANG, languageFromPath, type Lang } from '@key-guides/core'
import { useEffect, type ReactNode } from 'react'
import { loadUi } from './i18n.ts'
import type { Site } from './seo.ts'

export async function loadPage(site: Site, path: string) {
  const locale = languageFromPath(path)
  const page = locale && site.pages.find((p) => '/' + LANG_KEY[locale] + p.path === path)
  if (!locale || !page) throw notFound()
  await loadUi(locale)
  return { locale, page }
}
export function ThemeHead() {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `try{const t=localStorage.getItem('theme');document.documentElement.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{}`,
      }}
    />
  )
}
export function GuideDocument({ children, lang }: { children?: ReactNode; lang?: Lang }) {
  const locale = useRouterState({ select: (s) => languageFromPath(s.location.pathname) })
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator)
      void navigator.serviceWorker.register('/sw.js')
  }, [])
  return (
    <html lang={lang ?? locale ?? DEFAULT_LANG} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <ThemeHead />
        <HeadContent />
      </head>
      <body>
        {children ?? <Outlet />}
        <Scripts />
      </body>
    </html>
  )
}
