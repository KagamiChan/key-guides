import { Copy, Download, Menu } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  AboutVerificationPage,
  BuyEditionsPage,
  IntroGuidePage,
  StaffPage,
  TimelinePage,
  type EditorialPageProps,
  type Locale,
} from '@key-guides/ui'
import type { Guide, Menu as ChoiceMenu } from './catalog'
import { Town } from './town'
import { exportMarkdown } from './export-md'
import { languages, positions, translate } from './words'

export function roadmapLabels(g: Guide, locale: Locale) {
  const t = translate(locale)
  const labels: Record<string, string> = {}
  for (const { chapter } of g.savePoints) labels[chapter] = g.details.events.sections[chapter]!.title[positions[locale]]
  const first = g.savePoints[0]!.chapter
  labels[first] = t('全结局路线图 · 10 处', 'All-endings roadmap · 10 forks', '全エンド攻略 · 10か所')
  labels.mai += t(' · #118 需先通关舞的好结局', ' · #118 requires Mai’s good ending', ' · #118 は舞グッドエンド後')
  return labels
}

function Intro({ locale, editorial, guide }: EditorialPageProps & { guide?: Guide }) {
  const t = translate(locale)
  const manual = editorial.editions.flatMap((edition) => edition.links ?? []).find((link) => link.kind === 'manual')
  useEffect(() => {
    function jump() {
      const index = location.hash.match(/\/intro\/(\d+)$/)?.[1]
      if (index) document.querySelectorAll('.kg-editorial > section')[Number(index)]?.scrollIntoView()
    }
    jump()
    window.addEventListener('hashchange', jump)
    return () => window.removeEventListener('hashchange', jump)
  }, [])
  return (
    <>
      <div className="chapter intro-town">
        <Town day={7} />
      </div>
      <IntroGuidePage
        locale={locale}
        editorial={editorial}
        footerAction={
          <nav className="roadmap">
            <h2>{t('全结局存档点', 'All-endings roadmap', '全エンドのセーブ地点')}</h2>
            <div className="kg-row">
              {guide?.savePoints.map(({ menu, date }) => {
                const number = (guide.cards[menu] as ChoiceMenu).number
                return (
                  <a key={menu} className="kg-chip" href={'#' + number}>
                    {date[positions[locale]]} · #{number}
                    {number === 118 && t('（需先通关舞线）', ' (Mai clear)', '（舞クリア後）')}
                  </a>
                )
              })}
            </div>
            <a className="action" href="#1">
              {t('从 1月7日 开始', 'Start on January 7', '1月7日から始める')}
            </a>
            {manual && <a href={manual.url}>{manual.label[positions[locale]]}</a>}
          </nav>
        }
      />
    </>
  )
}

function Buy({ locale, editorial, guide }: EditorialPageProps & { guide: Guide }) {
  const t = translate(locale)
  const i = positions[locale]
  const { listening, questions, reminder } = guide.buyingNotes
  const current = editorial.editions.filter((edition) => edition.links?.some((link) => link.kind === 'store'))
  const historical = editorial.editions.filter((edition) => !current.includes(edition))
  return (
    <>
      <BuyEditionsPage locale={locale} editorial={{ ...editorial, editions: current }} />
      <div className="kg-editorial buying-notes" lang={locale}>
        <section>
          <h2>{t('早期版本', 'Earlier editions', '従来版')}</h2>
          {historical.map(({ title, summary, features, links }, index) => (
            <details key={index}>
              <summary>{title[i]}</summary>
              <p>{summary[i]}</p>
              <ul>
                {features.map((feature, j) => (
                  <li key={j}>{feature[i]}</li>
                ))}
              </ul>
              {links?.map(({ label, url, kind }) => (
                <a key={url} data-kind={kind} href={url}>
                  {label[i]}
                  <span className="kg-sr">
                    {locale === 'ja' ? '・' : ' · '}
                    {title[i]}
                  </span>
                </a>
              ))}
            </details>
          ))}
        </section>
        <section>
          <h2>{t('延伸聆听', 'Related listening', '関連音楽')}</h2>
          <ul>
            {listening.map(({ title, source }) => (
              <li key={source.url}>
                <a href={source.url}>{title[i]}</a> <span>{source.label[i]}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{t('购买前常见问题', 'Before you buy', '購入前によくある質問')}</h2>
          {questions.map(({ heading, body }, index) => (
            <details key={index}>
              <summary>{heading[i]}</summary>
              <p>{body[i]}</p>
            </details>
          ))}
        </section>
        <p>{reminder[i]}</p>
      </div>
    </>
  )
}

export function MarkdownExport({ guide, locale }: { guide: Guide; locale: Locale }) {
  const t = translate(locale)
  const [status, setStatus] = useState<{ message: string; error?: boolean }>()
  useEffect(() => {
    if (!status || status.error) return
    const timer = setTimeout(() => setStatus(undefined), 4000)
    return () => clearTimeout(timer)
  }, [status])
  function download() {
    const file = new Blob([exportMarkdown(guide, locale)], { type: 'text/markdown;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = `kanon-${locale}.md`
    link.click()
    setStatus({ message: t('已请求下载', 'Download requested', 'ダウンロードを要求しました') + ' · ' + link.download })
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  async function copy() {
    const markdown = exportMarkdown(guide, locale)
    try {
      await navigator.clipboard.writeText(markdown)
      setStatus({ message: t('已复制', 'Copied', 'コピーしました') })
    } catch {
      setStatus({
        error: true,
        message: t(
          '无法复制，请下载 .md 文件。',
          'Could not copy. Download the .md file instead.',
          'コピーできません。.md ファイルをダウンロードしてください。',
        ),
      })
    }
  }
  return (
    <details className="markdown-export">
      <summary>{t('导出完整攻略', 'Export full guide', '全攻略をエクスポート')}</summary>
      <div className="kg-row">
        <strong>{t('完整攻略（含剧透）', 'Full walkthrough (spoilers)', '全ルート攻略（ネタバレあり）')}</strong>
        <button className="action" onClick={download}>
          <Download aria-hidden />
          {t('下载 .md', 'Download .md', '.md をダウンロード')}
        </button>
        <button className="action" onClick={copy}>
          <Copy aria-hidden />
          {t('复制 Markdown', 'Copy Markdown', 'Markdown をコピー')}
        </button>
        <span role="status">{status?.message}</span>
      </div>
    </details>
  )
}

function About({ guide, ...props }: EditorialPageProps & { guide: Guide }) {
  const t = translate(props.locale)
  return (
    <AboutVerificationPage
      {...props}
      evidence={
        <>
          <MarkdownExport key={props.locale} guide={guide} locale={props.locale} />
          <a href={new URL('../../../data/steam/Kanon/verification.json', import.meta.url).href}>
            {t('查看验证报告（JSON）', 'View verification report (JSON)', '検証レポートを見る（JSON）')}
          </a>
          <a href={new URL('../out/assessment.txt', import.meta.url).href}>
            {t('阅读核验范围', 'Read the assessment', '検証範囲を読む')}
          </a>
          <a href={new URL('../out/method.txt?no-inline', import.meta.url).href}>
            {t('复现验证', 'Reproduce the checks', '検証を再現する')}
          </a>
          <a href={new URL('../out/license.txt?no-inline', import.meta.url).href}>
            {t('MIT 许可证', 'MIT license', 'MITライセンス')}
          </a>
        </>
      }
    />
  )
}

export const articles = {
  intro: Intro,
  timeline: (props: EditorialPageProps) => <TimelinePage {...props} buyHref={`#/${props.locale}/buy`} />,
  staff: StaffPage,
  buy: Buy,
  about: About,
}

const labels = {
  guide: ['攻略', 'Guide', '攻略'],
  intro: ['入门', 'Intro', '入門'],
  achievements: ['成就', 'Achievements', '実績'],
  timeline: ['时间线', 'Timeline', '年表'],
  staff: ['制作人员', 'Staff', 'スタッフ'],
  buy: ['购买', 'Buy', '購入'],
  about: ['关于', 'About', '概要'],
} as const
export type Page = keyof typeof labels
export const pages = Object.keys(labels) as Page[]
export const pageLabel = (page: Page, locale: Locale) => labels[page][positions[locale]]

export function pageRoute(hash: string) {
  if (!hash.startsWith('#/')) return
  const [, lang, path] = hash.split('/')
  const locale = languages.find((value) => value === lang)
  const page = pages.find((value) => value === path)
  if (locale && page) return { locale, page }
}

export function PageLinks({ page, locale }: { page: Page; locale: Locale }) {
  const links = pages.map((key) => (
    <a key={key} href={`#/${locale}/${key}`} aria-current={page === key ? 'page' : undefined}>
      {pageLabel(key, locale)}
    </a>
  ))
  return (
    <>
      <div className="page-links">{links}</div>
      <button
        className="menu-toggle"
        popoverTarget="page-menu"
        aria-label={translate(locale)('菜单', 'Menu', 'メニュー')}
      >
        <Menu />
      </button>
      <div id="page-menu" popover="auto" onClick={(event) => event.currentTarget.hidePopover()}>
        {links}
      </div>
    </>
  )
}
