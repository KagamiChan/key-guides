import { useState } from 'react'
import { parseKanonDat, parseKanonInfo } from '@key-guides/kanon/slot'
import { messages, type Locale } from '@key-guides/ui'
import { Files, FolderOpen } from 'lucide-react'
import { type Guide } from './catalog'
import { dateLabel, translate } from './words'

export function storyDay(titles: Record<Locale, string>) {
  const days = new Set<number>()
  for (const text of Object.values(titles)) {
    const match = /(?:\bJan(?:uary)?\.?\s+|(?:^|\D)0?1\s*月\s*|(?:^|\D)0?1[/-])(\d{1,2})(?!\d)/i.exec(
      text.normalize('NFKC'),
    )
    if (match) days.add(Number(match[1]))
  }
  const [day] = days
  if (days.size === 1 && day && day >= 7 && day <= 30) return day
}
export async function readSlot(file: File) {
  if (!/^data\d+\.(info|dat)$/i.test(file.name) || file.size > 130597) throw new Error('Unsupported file')
  const bytes = new Uint8Array(await file.arrayBuffer())
  return /\.info$/i.test(file.name) ? parseKanonInfo(bytes) : parseKanonDat(bytes)
}
type Result = { file: string; data?: Awaited<ReturnType<typeof readSlot>> }
export default function Slots({
  guide,
  locale,
  browse,
}: {
  guide: Guide
  locale: Locale
  browse: (date: number) => void
}) {
  const t = translate(locale)
  const [results, setResults] = useState<Result[]>([])
  const [busy, setBusy] = useState(false)
  async function inspect(files: File[], folder: boolean) {
    setBusy(true)
    const list: Result[] = []
    for (const file of files) {
      if (folder && !/^data\d+\.(info|dat)$/i.test(file.name)) continue
      try {
        list.push({ file: file.name, data: await readSlot(file) })
      } catch {
        list.push({ file: file.name })
      }
    }
    setResults(list.length ? list : [{ file: 'data*.info / data*.dat' }])
    setBusy(false)
  }
  return (
    <section className="slots">
      <h3>{t('本地存档', 'Local saves', 'ローカルセーブ')}</h3>
      <p>
        {t(
          '只在本机读取 data*.info 和 data*.dat，不上传、不修改进度。候选场景仅按标题日期推测。',
          'Inspect data*.info and data*.dat locally. No uploads or progress changes. Possible scenes use the title date only.',
          'data*.info と data*.dat を端末内で確認します。送信も進行状況の変更もありません。候補はタイトルの日付から推定します。',
        )}
      </p>
      <div className="kg-row">
        {[false, true].map((folder) => (
          <label key={String(folder)} className="action">
            {folder ? <FolderOpen /> : <Files />}
            {folder ? t('选择文件夹', 'Folder', 'フォルダー') : t('选择文件', 'Files', 'ファイル')}
            <input
              type="file"
              multiple
              className="kg-sr"
              disabled={busy}
              accept=".info,.dat"
              {...(folder ? { webkitdirectory: '' } : {})}
              onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                if (files.length) void inspect(files, folder)
                e.target.value = ''
              }}
            />
          </label>
        ))}
      </div>
      <div aria-live="polite">
        {results.map(({ file, data }, i) => {
          if (!data)
            return (
              <p key={i} className="kg-trap">
                {file} · {t('文件损坏或不支持此格式', 'Unsupported or corrupt file', '破損または未対応の形式です')}
              </p>
            )
          if (data.format === 'Kanon.dat/LZW')
            return (
              <p key={i} className="kg-info">
                {file} · LZW ✓ · {data.expanded} B · {t('位置未知', 'Location unknown', '位置不明')}
              </p>
            )
          const { year, month, day, hour, minute, second, millisecond } = data.timestamp
          const pad = (n: number) => String(n).padStart(2, '0')
          const time =
            [year, pad(month), pad(day)].join('-') +
            ' ' +
            [hour, minute, second].map(pad).join(':') +
            '.' +
            String(millisecond).padStart(3, '0')
          const d = storyDay(data.titles)
          const candidates = [
            ...new Set(guide.menus.filter((c) => Number(c.date.slice(3)) === d).map((c) => c.source.scene)),
          ]
          return (
            <section key={i} className="kg-slot">
              <h3>
                {messages[locale].review} · {file}
              </h3>
              <dl>
                <dt>{t('故事日期（仅按标题推测）', 'Story date (title only)', '物語の日付（タイトルから推定）')}</dt>
                <dd>{d ? dateLabel(d, locale) : messages[locale].unknown}</dd>
                <dt>{t('存档时间', 'Saved at', '保存日時')}</dt>
                <dd>{time}</dd>
              </dl>
              {d && (
                <button className="kg-link" onClick={() => browse(d)}>
                  {t('浏览 ', 'Browse ', '')}
                  {dateLabel(d, locale)}
                  {locale === 'ja' && 'を表示'}
                </button>
              )}
              {!!candidates.length && (
                <details>
                  <summary>{messages[locale].candidates}</summary>
                  {candidates.join(' · ')}
                </details>
              )}
            </section>
          )
        })}
      </div>
    </section>
  )
}
