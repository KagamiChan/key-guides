import { useState } from 'react'
import { LANG_KEY, localeSeparator, m } from '@key-guides/web-kit/i18n'
import { Modal } from '@key-guides/guide-ui'

export function Slot({ locale }: { locale: keyof typeof LANG_KEY }) {
  const opts = { locale }
  const [active, show] = useState(false)
  const [result, set] = useState('')
  const [retry, setRetry] = useState<File>()
  async function inspect(file: File) {
    setRetry(undefined)
    set(m.ui_loading({}, opts))
    let decoder
    try {
      decoder = await import('@key-guides/kanon/slot')
    } catch {
      set(m.ui_slot_unavailable({}, opts))
      setRetry(file)
      return
    }
    const isDat = file.name.toLowerCase().endsWith('.dat')
    if (isDat ? file.size > decoder.MAX_KANON_DAT_BYTES : file.size !== decoder.KANON_INFO_BYTES) {
      set(m.ui_slot_error({}, opts))
      return
    }
    let bytes
    try {
      bytes = new Uint8Array(await file.arrayBuffer())
    } catch {
      set(m.ui_slot_read({}, opts))
      return
    }
    try {
      const { parseKanonDat, parseKanonInfo } = decoder
      if (isDat) {
        const { format, expanded } = parseKanonDat(bytes)
        set(format + localeSeparator(locale) + m.ui_slot_bytes({ bytes: expanded }, opts))
      } else {
        const { titles, timestamp: t } = parseKanonInfo(bytes)
        const date = new Date(Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second))
        set(titles[LANG_KEY[locale]] + localeSeparator(locale) + date.toLocaleString(locale, { timeZone: 'UTC' }))
      }
    } catch {
      set(m.ui_slot_error({}, opts))
    }
  }
  return (
    <>
      <button className="kg-button" onClick={() => show(true)}>
        {m.ui_slot({}, opts)}
      </button>
      {active && (
        <Modal
          locale={locale}
          title={m.ui_slot({}, opts)}
          close={() => {
            setRetry(undefined)
            show(false)
            set('')
          }}
        >
          <label className="block">
            {m.ui_slot_help({}, opts)}
            <input
              className="kg-button mt-3 block w-full"
              type="file"
              accept=".info,.dat"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void inspect(file)
              }}
            />
          </label>
          <p role="status">{result}</p>
          {retry && (
            <button className="kg-button" onClick={() => void inspect(retry)}>
              {m.ui_retry({}, opts)}
            </button>
          )}
        </Modal>
      )}
    </>
  )
}
