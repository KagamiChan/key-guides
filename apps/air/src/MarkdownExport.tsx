import { useEffect, useRef, useState } from 'react'
import { Copy as CopyIcon, Download } from 'lucide-react'
import type { Copy } from './i18n'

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
    link.href = '/' + t.locale + '/guide-markdown/all'
    link.download = `AIR-Steam-${t.locale}.md`
    action.current++
    link.click()
    setMessage({
      text: t.downloadRequested + ' · ' + link.download,
    })
  }

  async function copy() {
    const request = ++action.current
    try {
      const response = await fetch('/' + t.locale + '/guide-markdown/all')
      if (!response.ok) throw Error(response.statusText)
      await navigator.clipboard.writeText(await response.text())
      if (action.current === request) setMessage({ text: t.copied })
    } catch {
      if (action.current === request)
        setMessage({
          error: true,
          text: t.copyFailed,
        })
    }
  }

  return (
    <details className="markdown-export">
      <summary>{t.exportGuide}</summary>
      <p>{t.exportWarning}</p>
      <div className="kg-row">
        <button className="primary" onClick={download}>
          <Download size={17} />
          {t.download}
        </button>
        <button className="secondary" onClick={copy}>
          <CopyIcon size={17} />
          {t.copyMarkdown}
        </button>
      </div>
      <p aria-live="polite">{message?.text}</p>
    </details>
  )
}
