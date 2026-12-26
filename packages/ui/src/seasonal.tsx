import { useLayoutEffect, useRef } from 'react'
import { Clock3, House, Leaf, Moon, Ribbon, Snowflake } from 'lucide-react'
import { messages } from './messages'
import type { DateRailProps } from './types'

export function FeatherMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M2 22Q11 17 19 6M6 19Q4 9 21 2Q21 13 15 15L16 12M13 16Q10 19 6 19" />
    </svg>
  )
}

const chapters = {
  dream: ['#42afe2', '#92ddff'],
  summer: ['#ebbc69', '#ffda99'],
  wing: ['#50b8b2', '#9de2db'],
  dawn: ['#f5a79c', '#ffd1bc'],
} as const

export function ChapterRibbon({ motif, label }: { motif: keyof typeof chapters; label: string }) {
  const [day, night] = chapters[motif]
  return (
    <span className="kg-ribbon kg-row" data-motif={motif} style={{ borderColor: `light-dark(${day},${night})` }}>
      {motif === 'dream' ? (
        <FeatherMark />
      ) : (
        <svg width="44" height="24" viewBox="0 0 44 24" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden>
          <path d="M1 19H43" />
          <path
            d={
              {
                summer: 'M9 19A13 13 0 0 1 35 19',
                wing: 'M4 16Q16 1 41 3Q34 9 23 9L31 10L18 13L21 14L6 16',
                dawn: 'M12 19Q22 11 32 19M22 6V12M9 10L14 14M35 10L30 14',
              }[motif]
            }
          />
        </svg>
      )}
      {label}
    </span>
  )
}

export function TaiyakiMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="#eab45f"
      strokeWidth="1.5"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M2 12Q4 6 9 6L13 3L14 7Q17 8 18 10L23 7L21 12L23 17L18 14Q15 19 11 18L9 20L8 17Q3 16 2 12Z" />
      <path d="M9 7Q13 12 9 17M12 10L16 14M12 14L16 10M2 13H5" fill="none" />
      <circle cx="6.5" cy="10" r=".6" />
    </svg>
  )
}

const motifs = {
  taiyaki: [TaiyakiMark, '#eab45f'],
  clock: [Clock3, '#8fbde3'],
  leaf: [Leaf, '#d98a6e'],
  crystal: [Snowflake, '#87c7c3'],
  crescent: [Moon, '#a39bdb'],
  ribbon: [Ribbon, '#dfa2b7'],
  rooftops: [House, '#a7b5ca'],
} as const

export function RouteMark({ motif, name }: { motif: keyof typeof motifs; name: string | null }) {
  if (!name) return null
  const [Icon, color] = motifs[motif]
  return (
    <span className="kg-row kg-route">
      <span style={{ backgroundColor: color }}>
        <Icon aria-hidden size={20} />
      </span>
      {name}
    </span>
  )
}

const january = Array.from({ length: 24 }, (_, i) => i + 7)

export function DateRail({ day, onDayChange, locale }: DateRailProps) {
  const rail = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const container = rail.current!
    const active = container.querySelector<HTMLElement>('[aria-current]')
    if (!active || container.scrollHeight <= container.clientHeight) return
    const top = active.offsetTop
    if (top < container.scrollTop || top + active.offsetHeight > container.scrollTop + container.clientHeight) {
      container.scrollTop = top - (container.clientHeight - active.offsetHeight) / 2
    }
  }, [day, locale])
  const label = messages[locale].date
  const format = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const date = (value: number) => format.format(Date.UTC(2000, 0, value))
  return (
    <nav lang={locale} aria-label={label} ref={rail} className="kg-rail">
      <label>
        {label}
        <select value={day} onChange={(event) => onDayChange(Number(event.target.value))}>
          {january.map((value) => (
            <option key={value} value={value}>
              {date(value)}
            </option>
          ))}
        </select>
      </label>
      <ol>
        {january.map((value) => (
          <li key={value}>
            <button type="button" aria-current={day === value ? 'date' : undefined} onClick={() => onDayChange(value)}>
              <span aria-hidden />
              {date(value)}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
