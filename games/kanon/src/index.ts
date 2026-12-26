import { readFileSync } from 'node:fs'
import { compile, readCatalog } from '@key-guides/compiler'
import { editorial, type KanonText } from './editorial.ts'
import { kanon } from './policy.ts'

export * from './editorial.ts'
export * from './policy.ts'

export interface SkipCause {
  id: string
  symptom: KanonText
  cause: KanonText
  refs: { menu: string, pick?: number, label: KanonText }[]
}

export interface SavePoint {
  id: string
  chapter: string
  menu: string
  date: KanonText
  title: KanonText
  purpose: KanonText
  branches: { label: KanonText, pick: number, leadsTo: KanonText }[]
}

export type Achievement = {
  id: string
  apiKey: string
  title: KanonText
  description: KanonText
  unlockHint: KanonText
} & (
  | { hidden: true, marker: number, exitId: string }
  | { hidden: false, marker?: never, exitId?: never }
)

function readGuideData(filename: string) {
  const url = new URL('../../../data/steam/Kanon/' + filename, import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8'))
}

export const loadSkipCauses = (): SkipCause[] => readGuideData('skip-causes.json')
export const loadSavePoints = (): SavePoint[] => readGuideData('save-points.json')
export const loadAchievements = (): Achievement[] => readGuideData('achievements.json')
export const loadEditorial = () => editorial

export function loadKanon() {
  const catalog = readCatalog(kanon)
  // The offline recovery catalog uses canonical names shared with its renderer.
  // Localize them before projecting cards, search terms and chapter headings.
  const common = catalog.events.sections.common!
  common.title = ['共通坏结局 · 结局回溯', 'Common · Ending recovery', '共通エンドのやり直し']
  const terminal = catalog.events.terminals[common.entries[0]!]!
  const canonical = terminal.title[0]
  terminal.title[0] = '共通坏结局'
  for (const note of Object.values(catalog.notes)) {
    for (const option of note.options) option[0] = option[0].replaceAll(canonical, terminal.title[0])
  }
  const bundle = compile(kanon, catalog)
  for (const item of bundle.search) {
    const prompt = catalog.anchors[item.id]?.prompt
    if (prompt && prompt[0] !== null) {
      item.zh.push(prompt[0])
      item.en.push(prompt[1])
      item.ja.push(prompt[2])
    }
  }
  const dates = kanon.calendar.map(date => ({
    date,
    menus: Object.values(bundle.cards)
      .filter(card => card.semanticKind === 'choice-menu' && card.date === date)
      .map(card => card.id),
  }))
  return { ...bundle, dates }
}
