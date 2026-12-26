import { useEffect, useRef, useState } from 'react'
import { Copy as CopyIcon, Download } from 'lucide-react'
import type { Copy } from './copy'
import { exportMarkdown } from './export-md'

export function MarkdownExport({ t }: { t: Copy }) {
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const action = useRef(0)
  useEffect(() => {
    if (!message || message.error) return
    const timer = setTimeout(() => setMessage(undefined), 4000)
    return () => clearTimeout(timer)
  }, [message])

  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([exportMarkdown(t)], { type: 'text/markdown;charset=utf-8' }))
    link.download = `AIR-Steam-${t.locale}.md`
    action.current++
    link.click()
    setMessage({
      text: t.text(['已请求下载', 'Download requested', 'ダウンロードをリクエストしました']) + ' · ' + link.download,
    })
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  async function copy() {
    const request = ++action.current
    try {
      await navigator.clipboard.writeText(exportMarkdown(t))
      if (action.current === request) setMessage({ text: t.text(['已复制', 'Copied', 'コピーしました']) })
    } catch {
      if (action.current === request)
        setMessage({
          error: true,
          text: t.text([
            '无法复制，请下载文件。',
            'Couldn’t copy. Download the file instead.',
            'コピーできません。ファイルをダウンロードしてください。',
          ]),
        })
    }
  }

  return (
    <details className="markdown-export">
      <summary>{t.text(['导出完整攻略', 'Export full guide', '攻略をすべて書き出す'])}</summary>
      <p>
        {t.text([
          '包含四章的选项、存档点和结局，有剧透。',
          'Includes choices, save points and ending spoilers for all four chapters.',
          '全4章の選択肢、セーブポイント、結末のネタバレを含みます。',
        ])}
      </p>
      <div className="kg-row">
        <button className="primary" onClick={download}>
          <Download size={17} />
          {t.text(['下载 .md', 'Download .md', '.md をダウンロード'])}
        </button>
        <button className="secondary" onClick={copy}>
          <CopyIcon size={17} />
          {t.text(['复制 Markdown', 'Copy Markdown', 'Markdown をコピー'])}
        </button>
      </div>
      <p aria-live="polite">{message?.text}</p>
    </details>
  )
}
