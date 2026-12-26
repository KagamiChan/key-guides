import type { Bundle } from '@key-guides/compiler'
import { chapters, menus, manifest } from './catalog'
export const foldSearch = (s: string) => s.normalize('NFKC').toLowerCase()
const normalize = (s: string) => foldSearch(s).trim()
interface Hit {
  id: string
  excerpt?: string
  routeMatch?: boolean
}

export function overviewMatch(query: string) {
  const key = normalize(query)
  return chapters.find(
    (ch) =>
      (ch.id === 'SUMMER' || ch.id === 'First Sky') && [ch.id, ...ch.aliases].some((alias) => normalize(alias) === key),
  )
}

export function createSearch(search: Bundle['search']) {
  const entries = search.map((item) => {
    const fields = [...item.zh, ...item.en, ...item.ja]
    const text = [...fields, ...item.aliases].map(normalize)
    return { id: item.id, fields, text, combined: text.join(' ') }
  })

  function matches(query: string): Hit[] {
    if (!query.trim()) return []
    const key = normalize(query)
    const date = /^(?:(july|august)\s+|(\d{1,2})[-/月])(\d{1,2})日?$/.exec(key)
    if (date) {
      const month = date[1] ? (date[1] === 'july' ? 7 : 8) : Number(date[2])
      const day = [month, Number(date[3])].map((n) => String(n).padStart(2, '0')).join('-')
      return search.filter(({ id }) => {
        return menus.some((menu) => menu.id === id && menu.date === day)
      })
    }
    const words = key.split(/\s+/)
    const hits = []
    for (const { id, fields, text, combined } of entries) {
      if (!words.every((word) => (/^#\d+(?:\.\d+)?$/.test(word) ? text.includes(word) : combined.includes(word))))
        continue

      const exact = text.indexOf(key)
      if (/^#\d+$/.test(key) && !menus.some((menu) => menu.id === id)) continue
      const phrase = exact >= 0 ? exact : text.findIndex((value) => value.includes(key))
      const index = phrase >= 0 ? phrase : text.findIndex((value) => words.some((word) => value.includes(word)))
      const rank = exact >= 0 ? 0 : phrase >= 0 ? 1 : 2
      hits.push({
        id,
        rank,
        excerpt: fields[index],
        routeMatch: index >= fields.length && manifest.nodeToSection[id] === key,
      })
    }
    return hits.sort((a, b) => a.rank - b.rank)
  }

  return matches
}
