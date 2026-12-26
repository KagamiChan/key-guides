import { useEffect } from 'react'
import { Menu } from 'lucide-react'
import { AchievementsView, messages } from '@key-guides/ui'
import { achievements, manifest } from './catalog'
import { Find, href, type View } from './Views'
import type { Reader } from './Guide'
const bookPages = ['intro', 'achievements', 'timeline', 'staff', 'buy', 'about'] as const
type BookPage = (typeof bookPages)[number]
export type Route = 'home' | View | BookPage
export function isBookPage(page?: string): page is BookPage {
  return bookPages.some((key) => key === page)
}

export function Navigation({ reader, view, section }: { reader: Reader; view: Route; section: string }) {
  const { t } = reader
  const home = '/' + t.locale + '/'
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
      {bookPages.map((page) => link(page, t[page], home + (page === 'intro' ? 'guide/intro' : page)))}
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

export function Achievements({
  reader,
  locate,
  chooseGoal,
  node,
}: {
  reader: Reader
  locate: (id: string) => void
  chooseGoal: (id: string) => void
  node?: string
}) {
  const { t, update, progress } = reader
  useEffect(() => {
    if (!node) return
    const index = achievements.findIndex((a) => a.exitId === node)
    document.querySelector<HTMLElement>(`.kg-achievements li:nth-child(${index + 1}) button`)?.focus()
  }, [node])
  return (
    <AchievementsView
      locale={t.locale}
      achievements={achievements}
      completed={new Set(progress.achievements)}
      onLocateInChart={locate}
      onGoalChange={chooseGoal}
      locateLabel={(id) =>
        ['summer', 'extra'].includes(manifest.nodeToSection[id]!) ? t.openChapter : messages[t.locale].locate
      }
      onCompletionChange={(id, checked) => update({ list: 'achievements', id, checked })}
    />
  )
}
