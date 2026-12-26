import { useState, type ComponentType, type ReactNode } from 'react'
import { LANG_KEY, type Lang } from '@key-guides/core'
import { m } from '@key-guides/web-kit/i18n'
import { browserSource, site, manifest, motif, days } from '@key-guides/web-kit/site'
import type { GuideData } from '@key-guides/web-kit/start'
import { SiteShell, EditorialShell } from './shell.tsx'
import { Walkthrough } from './walkthrough.tsx'
import { ReferenceToken } from './nodes.tsx'
import { createGuide } from './model.ts'

function Directory({ locale, page }: GuideData) {
  const [spoilers, reveal] = useState(false)
  const g = createGuide(manifest, [], locale, spoilers)
  const opts = { locale }
  if (page.day) {
    const menus = days[page.day]
    return menus.length ? (
      <div className="flex flex-wrap gap-2">
        {menus.map(({ id, label }) => (
          <ReferenceToken
            key={id}
            guide={g}
            token={{ ...g.link(id), label: g.titles.get(manifest.owners[id]) + g.sep + label[g.key] }}
          />
        ))}
      </div>
    ) : (
      <p>{m.ui_empty_day({}, opts)}</p>
    )
  }
  return (
    <>
      <button className="kg-button" aria-pressed={spoilers} onClick={() => reveal(!spoilers)}>
        {m.ui_show_spoilers({}, opts)}
      </button>
      {manifest.achievements.map((a) => {
        const label = g.hidden.has(a.apiKey) ? m.ui_hidden({}, opts) : a.title[g.key]
        return (
          <p key={a.apiKey}>
            {a.status === 'marked' ? (
              <ReferenceToken guide={g} token={{ ...g.link(a.apiKey), label }} />
            ) : (
              label + g.sep + m[`ui_${a.status}`]({}, opts)
            )}
          </p>
        )
      })}
    </>
  )
}
function Calendar({ locale }: { locale: Lang }) {
  const key = LANG_KEY[locale]
  return (
    <nav>
      <h2>{m.ui_calendar({}, { locale })}</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {site.pages
          .filter((p) => p.day)
          .map((p) => (
            <a className="kg-chip" key={p.path} href={'/' + key + p.path}>
              {p.label[key]}
            </a>
          ))}
      </div>
    </nav>
  )
}
export function GuidePage({
  data,
  content,
  tools,
}: {
  data: GuideData
  content: Record<string, ComponentType>
  tools?: ReactNode
}) {
  const { page, locale } = data
  const key = LANG_KEY[locale]
  const Body = content['../content/' + page.content + '.' + locale + '.mdx']
  const home = page.path === '/'
  const index = home || page.content === 'intro'
  return (
    <SiteShell {...{ locale, manifest, motif, tools }} path={page.path}>
      {page.section ? (
        <Walkthrough {...data} manifest={manifest} source={browserSource} />
      ) : (
        <>
          {home && (
            <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl">
              <img className="h-72 w-full object-cover sm:h-96" src="/cover.svg" alt="" />
              <div className="absolute inset-0 flex flex-col justify-center bg-linear-to-r from-slate-950/65 via-slate-950/35 to-transparent pl-[7%] text-white md:bg-none">
                <p className="mb-6 text-6xl font-light tracking-widest sm:text-8xl">{manifest.game}</p>
                <a className="kg-button w-fit" href={'/' + key + '/guide/intro'}>
                  {m.ui_intro({}, { locale })} →
                </a>
              </div>
            </div>
          )}
          <EditorialShell title={page.label[key]}>
            {Body ? <Body /> : <Directory {...data} />}
            {index && (
              <nav className="flex flex-wrap gap-3">
                {manifest.sections.map((s) => (
                  <a key={s.id} className="kg-button" href={'/' + key + '/guide/' + s.id}>
                    {s.label[key]}
                  </a>
                ))}
              </nav>
            )}
            {manifest.calendar.length > 0 && (index || page.day) && <Calendar locale={locale} />}
          </EditorialShell>
        </>
      )}
      <footer className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 border-t py-6 text-sm">
        {site.pages
          .filter((p) => !p.section && !p.day)
          .map((p) => (
            <a key={p.path} href={'/' + key + p.path} aria-current={p.path === page.path ? 'page' : undefined}>
              {p.label[key]}
            </a>
          ))}
      </footer>
    </SiteShell>
  )
}
