import { useEffect, type ReactNode } from 'react'
import verification from '../../../data/steam/AIR/verification.json?url'
import license from '../out/LICENSE.txt?url&no-inline'
import { AboutVerificationPage, BuyEditionsPage, StaffPage, TimelinePage } from '@key-guides/ui'
import { buyingGuide, editorial } from './editorial'
import { manual } from './catalog'
import { translate } from './i18n'
import type { Lang } from '@key-guides/web-kit/i18n'
import { content } from './content'
import { MarkdownExport } from './MarkdownExport'

const current = editorial.editions.filter((item) => item.links?.some((link) => link.kind === 'store'))
const earlier = editorial.editions.filter((item) => !item.links?.some((link) => link.kind === 'store'))

export function Book({ page, lang, node }: { page: string; lang: Lang; node?: string }) {
  const t = translate(lang)
  const Content = content(page, lang)
  const props = { locale: t.locale, editorial }
  useEffect(() => {
    if (page !== 'intro' || !node) return
    const section = document.querySelectorAll('.kg-editorial section')[Number(node)]
    const recipes = section?.closest('details')
    if (recipes) recipes.open = true
    const frame = requestAnimationFrame(() => section?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [page, node])
  function Editions({ children }: { children?: ReactNode }) {
    return (
      <>
        <BuyEditionsPage locale={t.locale} editorial={{ ...editorial, editions: current }} />
        <div className="edition-notes" lang={t.locale}>
          <section className="earlier-editions">
            <h2>{t.earlier}</h2>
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
          {children}
        </div>
      </>
    )
  }
  function Verification() {
    return (
      <AboutVerificationPage
        locale={t.locale}
        editorial={{ ...editorial, about: { ...editorial.about, sections: [] } }}
        evidence={
          <>
            <a href={verification}>{t.evidence} (JSON)</a>
            <a href="/AIR-assessment.md" download="AIR-assessment.md">
              {t.assessment} (Markdown)
            </a>
            <a href="/README.md" download="README.md">
              {t.reproduce} (README)
            </a>
            <a href={license} download="LICENSE.txt">
              {t.license}
            </a>
            <MarkdownExport key={t.locale} t={t} />
          </>
        }
      />
    )
  }
  const body = (
    <Content
      components={{
        Editions,
        Verification,
        Staff: () => <StaffPage {...props} />,

        Actions: () => (
          <div className="actions">
            <a href={'/' + t.locale + '/guide/d18?view=guide'}>{t.guide}</a>
            <a href={manual.url}>{t.text(manual.label)}</a>
          </div>
        ),
        Recipes: ({ children }: { children?: ReactNode }) => (
          <details className="recipes">
            <summary>{t.recipes}</summary>
            {children}
          </details>
        ),
        Start: () => (
          <a className="primary" href={'/' + t.locale + '/guide/d18?view=chart'}>
            {t.start} →
          </a>
        ),
      }}
    />
  )
  if (page === 'intro')
    return (
      <article className="kg-editorial" lang={t.locale}>
        {body}
      </article>
    )
  return (
    <div className={'article-' + page} lang={t.locale}>
      {page === 'timeline' && <TimelinePage {...props} buyHref={'/' + t.locale + '/buy'} />}
      {body}
    </div>
  )
}
