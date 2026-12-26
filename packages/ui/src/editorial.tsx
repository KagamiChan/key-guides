import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import {
  category,
  filters,
  filterTimeline,
  timelineDate,
  translate,
  type Edition,
  type TimelineCategory,
  type TimelineFilter,
} from './guidebook'
import type { EditorialPageProps, Localized } from './types'

type Editorial = EditorialPageProps['editorial']
type Sources = NonNullable<Editorial['about']['sources']>

function Citations({ locale, sources }: Localized & { sources: Sources }) {
  const text = translate(locale)
  return (
    <div className="kg-row kg-citations">
      <span>{text(['资料来源', 'Sources', '出典'])}</span>
      {sources.map(({ label, url }) => (
        <a key={url} href={url}>
          {text(label)} <ExternalLink aria-hidden size={14} />
        </a>
      ))}
    </div>
  )
}

export function EditorialShell({ title, locale, children }: Localized & { title: string; children: ReactNode }) {
  return (
    <article className="kg-editorial" lang={locale}>
      <h1>{title}</h1>
      {children}
    </article>
  )
}

function Sections({ sections, locale }: Localized & { sections: EditorialPageProps['editorial']['intro'] }) {
  const text = translate(locale)
  return sections.map(({ heading, body }, index) => (
    <section key={index}>
      <h2>{text(heading)}</h2>
      <p>{text(body)}</p>
    </section>
  ))
}

export function IntroGuidePage({ locale, editorial, footerAction }: EditorialPageProps & { footerAction?: ReactNode }) {
  const text = translate(locale)
  return (
    <EditorialShell
      locale={locale}
      title={text(['入门与游玩顺序', 'Getting started and play order', '遊び方と攻略順'])}
    >
      <Sections locale={locale} sections={editorial.intro} />
      {footerAction}
    </EditorialShell>
  )
}

const buyTitle = ['购买与版本对比', 'Buying guide and editions', '購入ガイドと各版の違い'] as const

function TimelineDate({ date, locale }: Localized & { date: string }) {
  const label = timelineDate(date, locale)
  const year = date.slice(0, 4)
  const [before, after] = label.split(year)
  return (
    <time dateTime={date}>
      {before}
      <strong>{year}</strong>
      {after}
    </time>
  )
}

export function TimelinePage({
  locale,
  editorial,
  filterLabels,
  buyHref,
}: EditorialPageProps & {
  filterLabels?: Partial<Record<TimelineCategory | TimelineFilter, string>>
  buyHref?: string
}) {
  const text = translate(locale)
  const [filter, setFilter] = useState<TimelineFilter>('all')
  const labels = {
    all: text(['全部', 'All', 'すべて']),
    games: text(['全部游戏', 'All games', 'ゲーム全般']),
    pc: filterLabels?.game ?? text(['早期 PC 版', 'Original PC', '初期のPC版']),
    console: text(['主机与掌机', 'Console', '家庭用・携帯機']),
    anime: text(['动画', 'Anime', 'アニメ']),
    steam: filterLabels?.release ?? text(['Steam 与新版', 'Steam / Modern', 'Steam・新版']),
    media: text(['音乐与出版', 'Music / Media', '音楽・出版']),
    ...filterLabels,
  }
  const entries = filterTimeline(editorial.timeline, filter)
  const count = entries.length
  return (
    <EditorialShell locale={locale} title={text(['发行年表', 'Release timeline', '発売・放送年表'])}>
      {editorial.timelineScope && <p>{text(editorial.timelineScope)}</p>}
      {buyHref && <a href={buyHref}>{text(buyTitle)}</a>}
      <div className="kg-filters" role="group" aria-label={text(['筛选年表', 'Filter timeline', '年表の絞り込み'])}>
        {filters.map((tag) => (
          <button
            key={tag}
            type="button"
            className="kg-chip"
            aria-pressed={filter === tag}
            onClick={() => setFilter(tag)}
          >
            {labels[tag]}
          </button>
        ))}
      </div>
      <p role="status" className="kg-result-count">
        {labels[filter]}
        {locale === 'ja' ? '・' : ' · '}
        {text([`${count} 条记录`, count === 1 ? '1 result' : `${count} results`, `${count}件`])}
      </p>
      <ol className="kg-timeline">
        {entries.map(({ date, tag, title, summary, source }, index) => (
          <li key={index}>
            <div className="kg-milestone">
              <div className="kg-row">
                <TimelineDate date={date} locale={locale} />
                <span className="kg-badge kg-info">{labels[category(tag)]}</span>
              </div>
              <h2>{text(title)}</h2>
              <p>{text(summary)}</p>
              {source && <Citations locale={locale} sources={[source]} />}
            </div>
          </li>
        ))}
      </ol>
    </EditorialShell>
  )
}

export function StaffPage({ locale, editorial }: EditorialPageProps) {
  const text = translate(locale)
  const prefix = useId()
  const groups = editorial.staffGroups
  if (groups)
    return (
      <EditorialShell locale={locale} title={text(['制作人员与配音阵容', 'Staff & cast', 'スタッフ・キャスト'])}>
        <nav className="kg-staff-index" aria-label={text(['跳转到分组', 'Jump to a section', '項目へ移動'])}>
          {groups.map(({ id, title }) => (
            <button
              key={id}
              className="kg-link"
              type="button"
              onClick={() => {
                const heading = document.getElementById(prefix + id)!
                heading.focus({ preventScroll: true })
                heading.scrollIntoView({ block: 'start', behavior: 'instant' })
              }}
            >
              {text(title)}
            </button>
          ))}
        </nav>
        {groups.map(({ id, title, scope, columns, rows, sources }) => (
          <section key={id} className="kg-staff-group">
            <h2 id={prefix + id} tabIndex={-1}>
              {text(title)}
            </h2>
            {scope && <p>{text(scope)}</p>}
            <table>
              <caption className="kg-sr">{text(title)}</caption>
              <thead>
                <tr>
                  <th scope="col">{columns ? text(columns[0]) : text(['职务', 'Role', '担当'])}</th>
                  <th scope="col">{columns ? text(columns[1]) : text(['制作人员', 'Credit', 'スタッフ'])}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ role, name, note, sources }, index) => (
                  <tr key={index}>
                    <th scope="row">{text(role)}</th>
                    <td>
                      {text(name)}
                      {note && <p className="kg-credit-note">{text(note)}</p>}
                      {sources && <Citations locale={locale} sources={sources} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sources && <Citations locale={locale} sources={sources} />}
          </section>
        ))}
      </EditorialShell>
    )
  return (
    <EditorialShell locale={locale} title={text(['制作人员', 'Staff and credits', '制作スタッフ'])}>
      <dl className="kg-credits">
        {editorial.staff.map(({ name, role }, index) => (
          <div key={index}>
            <dt>{text(name)}</dt>
            <dd>{text(role)}</dd>
          </div>
        ))}
      </dl>
    </EditorialShell>
  )
}

function EditionComparison({ locale, rows }: Localized & { rows: NonNullable<Editorial['comparisonRows']> }) {
  const text = translate(locale)
  const caption = useId()
  const region = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  useEffect(() => {
    const wrapper = region.current!
    const observer = new ResizeObserver(() => setOverflow(wrapper.scrollWidth > wrapper.clientWidth))
    observer.observe(wrapper)
    observer.observe(wrapper.querySelector('table')!)
    return () => observer.disconnect()
  }, [])
  return (
    <section className="kg-comparison">
      {overflow && (
        <p>
          {text([
            '左右滑动查看更多版本',
            'Scroll sideways for more editions',
            '横にスクロールしてほかの版を確認できます',
          ])}
        </p>
      )}
      <div ref={region} role="region" aria-labelledby={caption} tabIndex={overflow ? 0 : undefined}>
        <table>
          <caption id={caption}>{text(['版本速览', 'At a glance', '各版の比較'])}</caption>
          <thead>
            <tr>
              <th scope="col">{text(['对比项', 'Feature', '項目'])}</th>
              <th scope="col">Steam</th>
              <th scope="col">Nintendo Switch</th>
              <th scope="col">{text(['早期版本', 'Earlier editions', '従来版'])}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <th scope="row">{text(row.feature)}</th>
                <td>{text(row.steam)}</td>
                <td>{text(row.switch)}</td>
                <td>{text(row.legacy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function BuyEditionsPage({
  locale,
  editorial,
  actionLabel,
}: EditorialPageProps & {
  actionLabel?: (edition: Edition, index: number) => string | undefined
}) {
  const text = translate(locale)
  return (
    <EditorialShell locale={locale} title={text(buyTitle)}>
      <div className="kg-editions">
        {editorial.editions.map((edition, index) => {
          const { title, summary, features, url, links } = edition
          return (
            <section key={index}>
              <h2>{text(title)}</h2>
              <p>{text(summary)}</p>
              <ul>
                {features.map((feature, i) => (
                  <li key={i}>{text(feature)}</li>
                ))}
              </ul>
              {links ? (
                <div className="kg-edition-actions">
                  {links.map(({ label, url, kind }) => (
                    <a key={url} className="kg-chip" data-kind={kind} href={url}>
                      {text(label)}
                      <span className="kg-sr">
                        {locale === 'ja' ? '・' : ' · '}
                        {text(title)}
                      </span>
                      <ExternalLink aria-hidden size={16} />
                    </a>
                  ))}
                </div>
              ) : (
                url && (
                  <a className="kg-row" href={url}>
                    {actionLabel?.(edition, index) ?? text(['前往商店', 'View in store', 'ストアで見る'])}
                    <span className="kg-sr"> · {text(title)}</span>
                    <ExternalLink aria-hidden size={16} />
                  </a>
                )
              )}
            </section>
          )
        })}
      </div>
      {editorial.comparisonRows && <EditionComparison locale={locale} rows={editorial.comparisonRows} />}
    </EditorialShell>
  )
}

function CorrectionTemplate({ locale, template }: Localized & { template: string }) {
  const text = translate(locale)
  const [copied, setCopied] = useState<boolean>()
  async function copy() {
    try {
      await navigator.clipboard.writeText(template)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <>
      <pre className="kg-template">{template}</pre>
      <button type="button" className="kg-chip" onClick={copy}>
        {text(['复制勘误模板', 'Copy correction template', '訂正用の書式をコピー'])}
      </button>
      <p role="status">
        {copied !== undefined &&
          (copied
            ? text(['已复制', 'Copied', 'コピーしました'])
            : text([
                '请手动选择并复制模板。',
                'Select and copy the template manually.',
                '書式を選択して手動でコピーしてください。',
              ]))}
      </p>
    </>
  )
}

export function AboutVerificationPage({ locale, editorial, evidence }: EditorialPageProps & { evidence?: ReactNode }) {
  const text = translate(locale)
  const { sections, verification, licenses, errata, sources } = editorial.about
  return (
    <EditorialShell
      locale={locale}
      title={text(['关于本站与验证方法', 'About this guide and verification', 'この攻略と検証について'])}
    >
      <Sections locale={locale} sections={sections} />
      <section className="kg-colophon">
        <table>
          <caption>{text(['形式化验证摘要', 'Formal verification summary', '形式検証の概要'])}</caption>
          <tbody>
            {verification.map(({ label, value }, index) => (
              <tr key={index}>
                <th scope="row">{text(label)}</th>
                <td>{text(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {evidence && <div className="kg-row kg-evidence">{evidence}</div>}
      </section>
      {licenses && (
        <section className="kg-about-block">
          <h2>{text(['许可协议', 'Licenses', 'ライセンス'])}</h2>
          <dl className="kg-credits">
            {licenses.map(({ label, value, url }, index) => (
              <div key={index}>
                <dt>{text(label)}</dt>
                <dd>
                  {url ? (
                    <a href={url}>
                      {text(value)} <ExternalLink aria-hidden size={16} />
                    </a>
                  ) : (
                    text(value)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {errata && (
        <section className="kg-about-block">
          <h2>{text(['勘误', 'Corrections', '訂正'])}</h2>
          <p>{text(errata.body)}</p>
          {errata.template && <CorrectionTemplate key={locale} locale={locale} template={text(errata.template)} />}
          {errata.link && (
            <a href={errata.link.url}>
              {text(errata.link.label)} <ExternalLink aria-hidden size={16} />
            </a>
          )}
        </section>
      )}
      {sources && (
        <section className="kg-about-block">
          <h2>{text(['资料来源', 'Sources', '出典'])}</h2>
          <ul>
            {sources.map(({ label, url }) => (
              <li key={url}>
                <a href={url}>
                  {text(label)} <ExternalLink aria-hidden size={16} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </EditorialShell>
  )
}
