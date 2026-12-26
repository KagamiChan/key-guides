import { HeadContent, Scripts, notFound, Outlet, useRouterState } from '@tanstack/react-router'
import { LANG_KEY, localeSeparator, DEFAULT_LANG, languageFromPath, type Lang } from '@key-guides/core'
import { useEffect, type ReactNode } from 'react'
import { loadUi, m } from './i18n.ts'
import { assetSource, browserSource, manifest, site } from './site.ts'
import { pageHead, type Site } from './seo.ts'

export async function loadPage(site: Site, path: string) {
  const locale = languageFromPath(path)
  const page = locale && site.pages.find((p) => '/' + LANG_KEY[locale] + p.path === path)
  await loadUi(locale ?? DEFAULT_LANG)
  if (!locale || !page) throw notFound()
  return { locale, page }
}
export async function loadGuide({ location }: { location: { pathname: string; searchStr: string } }) {
  const result = await loadPage(site, location.pathname)
  const query = new URLSearchParams(location.searchStr)
  const section = result.page.section
  const sections = section
    ? await (
        import.meta.env.SSR ? assetSource((await import('cloudflare:workers')).env.ASSETS) : browserSource
      ).chapter(manifest, section)
    : []
  return { ...result, sections, reading: query.get('view') === 'reading', node: query.get('node') ?? undefined }
}
export type GuideData = Awaited<ReturnType<typeof loadGuide>>
export function guideHead({ loaderData }: { loaderData?: GuideData }) {
  return loaderData ? pageHead(site, loaderData.page, loaderData.locale) : {}
}

export function MissingPage() {
  const locale = useRouterState({ select: (s) => languageFromPath(s.location.pathname) ?? DEFAULT_LANG })
  const home = '/' + LANG_KEY[locale] + '/'
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-6">
      <h1 className="text-2xl">
        404{localeSeparator(locale)}
        {m.ui_not_found({}, { locale })}
      </h1>
      <a className="kg-button inline-block" href={home}>
        {m.ui_home({}, { locale })}
      </a>
      {manifest.calendar.length > 0 && (
        <a className="kg-button inline-block" href={home + '#calendar'}>
          {m.ui_calendar({}, { locale })}
        </a>
      )}
    </main>
  )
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
