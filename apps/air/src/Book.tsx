import { useEffect } from 'react'
import verification from '../../../data/steam/AIR/verification.json?url'
import assessment from '../../../data/steam/AIR/acceptance.md?url&no-inline'
import method from '../../../README.md?url&no-inline'
import license from '../out/LICENSE.txt?url&no-inline'
import { Menu } from 'lucide-react'
import {
  AboutVerificationPage,
  AchievementsView,
  BuyEditionsPage,
  StaffPage,
  IntroGuidePage,
  messages,
  TimelinePage,
} from '@key-guides/ui'
import { achievements, buyingGuide, cards, editorial } from './catalog'
import { Find, href, type View } from './Views'
import type { Reader } from './Guide'
import { MarkdownExport } from './MarkdownExport'

const bookPages = ['intro', 'achievements', 'timeline', 'staff', 'buy', 'about'] as const
type BookPage = (typeof bookPages)[number]
export type Route = 'home' | View | BookPage
export function isBookPage(page?: string): page is BookPage {
  return bookPages.some((key) => key === page)
}

export function Navigation({ reader, view, section }: { reader: Reader; view: Route; section: string }) {
  const { t } = reader
  const home = '#/' + t.locale
  const link = (page: Route, label: string, url: string) => (
    <a
      className="nav-item"
      key={page}
      href={url}
      aria-current={
        view === page || (page === 'guide' && ['read', 'chart', 'progress'].includes(view)) ? 'page' : undefined
      }
    >
      {label}
    </a>
  )
  const links = (
    <>
      {link('home', t.home, home)}
      {link('guide', t.planner, href(reader, 'guide', section))}
      {bookPages.map((page) => link(page, t[page], home + '/' + page))}
    </>
  )
  return (
    <>
      <div className="site-links">{links}</div>
      <button className="menu-toggle nav-item" popoverTarget="site-menu" aria-label={t.menu}>
        <Menu size={21} />
      </button>
      <div id="site-menu" popover="auto" onClick={(e) => e.currentTarget.hidePopover()}>
        {links}
      </div>
      <Find reader={reader} pages={bookPages.map((page) => ({ page, title: t[page] }))} />
    </>
  )
}

export const manual = editorial.editions.flatMap((item) => item.links ?? []).find((link) => link.kind === 'manual')!

const current = editorial.editions.filter((item) => item.links?.some((link) => link.kind === 'store'))
const earlier = editorial.editions.filter((item) => !item.links?.some((link) => link.kind === 'store'))

export function Book({
  reader,
  page,
  focus,
  locate,
  chooseGoal,
}: {
  reader: Reader
  page: BookPage
  focus?: { id: string }
  locate: (id: string) => void
  chooseGoal: (id: string) => void
}) {
  const { t, progress, update } = reader
  const props = { locale: t.locale, editorial }
  const introIndex = location.hash.match(/\/intro\/(\d+)$/)?.[1]
  useEffect(() => {
    if (!introIndex) return
    const section = document.querySelectorAll('.kg-editorial section')[Number(introIndex)]
    const recipes = section?.closest('details')
    if (recipes) recipes.open = true
    section?.scrollIntoView()
  }, [introIndex])
  useEffect(() => {
    if (page !== 'achievements' || !focus) return
    const index = achievements.findIndex((a) => a.exitId === focus.id)
    document.querySelector<HTMLElement>(`.kg-achievements li:nth-child(${index + 1}) button`)?.focus()
  }, [page, focus])
  switch (page) {
    case 'achievements':
      return (
        <AchievementsView
          locale={t.locale}
          achievements={achievements}
          completed={new Set(progress.achievements)}
          onLocateInChart={locate}
          onGoalChange={chooseGoal}
          locateLabel={(id) =>
            ['summer', 'extra'].includes(cards[id]!.section) ? t.openChapter : messages[t.locale].locate
          }
          onCompletionChange={(id, checked) => update({ list: 'achievements', id, checked })}
        />
      )
    case 'intro':
      return (
        <IntroGuidePage
          locale={t.locale}
          editorial={{ ...editorial, intro: editorial.intro.slice(0, 2) }}
          footerAction={
            <>
              <div className="actions">
                <a href={href(reader, 'guide')}>{t.guide}</a>
                <a href={manual.url}>{t.text(manual.label)}</a>
              </div>
              <details className="recipes">
                <summary>{t.recipes}</summary>
                {editorial.intro.slice(2).map(({ heading, body }) => (
                  <section key={heading[1]}>
                    <h2>{t.text(heading)}</h2>
                    <p>{t.text(body)}</p>
                  </section>
                ))}
              </details>
              <a className="primary" href={href(reader, 'chart')}>
                {t.start} →
              </a>
            </>
          }
        />
      )
    case 'timeline':
      return <TimelinePage {...props} buyHref={`#/${t.locale}/buy`} />
    case 'staff':
      return <StaffPage {...props} />
    case 'buy':
      return (
        <>
          <BuyEditionsPage locale={t.locale} editorial={{ ...editorial, editions: current }} />
          <div className="edition-notes" lang={t.locale}>
            <section className="earlier-editions">
              <h2>{t.text(['早期版本', 'Earlier editions', '従来版'])}</h2>
              {earlier.map(({ title, summary, features, links }) => (
                <details key={title[1]}>
                  <summary>{t.text(title)}</summary>
                  <p>{t.text(summary)}</p>
                  <ul>
                    {features.map((feature) => (
                      <li key={feature[1]}>{t.text(feature)}</li>
                    ))}
                  </ul>
                  {links?.map((link) => (
                    <a key={link.url} data-kind={link.kind} href={link.url}>
                      {t.text(link.label)}
                      <span className="kg-sr"> {t.text(title)}</span>
                    </a>
                  ))}
                </details>
              ))}
            </section>
            <section>
              <h2>{t.text(buyingGuide.related)}</h2>
              <ul>
                {buyingGuide.albums.map((album) => (
                  <li key={album.url}>
                    <a href={album.url}>{t.text(album.title)}</a>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h2>{t.text(buyingGuide.faq)}</h2>
              {buyingGuide.questions.map(({ heading, body }) => (
                <details key={heading[1]}>
                  <summary>{t.text(heading)}</summary>
                  <p>{t.text(body)}</p>
                </details>
              ))}
            </section>
            <p>{t.text(buyingGuide.reminder)}</p>
          </div>
        </>
      )
    case 'about':
      return (
        <AboutVerificationPage
          {...props}
          evidence={
            <>
              <a href={verification}>{t.evidence} (JSON)</a>
              <a href={assessment} download="AIR-assessment.md">
                {t.text(['阅读核验范围', 'Read the assessment', '検証範囲を読む'])} (Markdown)
              </a>
              <a href={method} download="README.md">
                {t.text(['复现验证', 'Reproduce the checks', '検証を再現する'])} (README)
              </a>
              <a href={license} download="LICENSE.txt">
                {t.text(['MIT 许可证', 'MIT license', 'MITライセンス'])}
              </a>
              <MarkdownExport key={t.locale} t={t} />
            </>
          }
        />
      )
  }
}
