import type { GamePolicy } from '@key-guides/compiler'

const calendar = Array.from({ length: 24 }, (_, i) => '01-' + String(i + 7).padStart(2, '0'))
const days = calendar.slice(0, 14).map((date) => 'jan' + Number(date.slice(3)))
const routes = ['makoto', 'mai', 'sayuri', 'shiori', 'ayu', 'nayuki', 'common']
// Steam ending markers for Common, Ayu, Makoto, Shiori and Mai bad endings.
export const badEndingMarkers = new Set([1, 2, 5, 7, 9])

export const kanon = {
  game: 'Kanon',
  app: 2850310,
  build: 25386434,
  sha256: 'aea74b16f0970c31fca1dbecacb1a5bf698689345342e31acf998d9c3b6f432d',
  achievementSchema: {
    sha256: 'ff414cdeaef9dfd685937a9f4d36f8a0bf3d3e76db7670fbb3ad06735d8c4e04',
    count: 14,
  },
  roots: ['seen050/0', 'seen050/1', 'seen050/2', 'seen050/3'],
  clearBits: { 12001: 1, 12002: 2 },
  scoreRegister: 6005,
  routes: ['makoto', 'mai', 'ayu', 'nayuki', 'shiori', 'sayuri'],
  calendar,
  sections: [...days, ...routes],
  chapters: [
    ...days.map((id, i) => ({ id, sections: [id], aliases: [calendar[i]!, 'Jan ' + (i + 7)] })),
    ...routes.map((id) => ({ id, sections: [id], aliases: [id[0]!.toUpperCase() + id.slice(1)] })),
  ],
} satisfies GamePolicy & { calendar: string[] }

type Clear = boolean | 'unknown'
export function kanonRoots(history: 0 | 1 | 2 | 3 | 'unknown' | { nayuki: Clear; mai: Clear }) {
  if (typeof history === 'number') return [kanon.roots[history]!]
  if (history === 'unknown') return [...kanon.roots]
  return kanon.roots.filter(
    (_, bits) =>
      (history.nayuki === 'unknown' || !!(bits & 1) === history.nayuki) &&
      (history.mai === 'unknown' || !!(bits & 2) === history.mai),
  )
}
