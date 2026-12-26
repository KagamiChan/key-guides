import { useState } from 'react'
import { LANG_KEY, localeSeparator, m } from '@key-guides/web-kit/i18n'
import { Modal } from '@key-guides/guide-ui'

export function Slot({ locale }: { locale: keyof typeof LANG_KEY }) {
  const opts = { locale }
  const [active, show] = useState(false)
  const [result, set] = useState('')
  async function inspect(file: File) {
    set(m.ui_loading({}, opts))
    try {
      const { parseKanonDat, parseKanonInfo } = await import('@key-guides/kanon/slot')
      const bytes = new Uint8Array(await file.slice(0, 131072).arrayBuffer())
      if (file.name.toLowerCase().endsWith('.dat')) {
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
                if (file) void inspect(file)
              }}
            />
          </label>
          <p role="status">{result}</p>
        </Modal>
      )}
    </>
  )
}
