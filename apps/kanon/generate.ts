import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import {
  buyingNotes,
  loadAchievements,
  loadEditorial,
  loadKanon,
  loadSavePoints,
  loadSkipCauses,
} from '@key-guides/kanon'
import { AchievementSchema, EditorialBundleSchema, SavePointSchema, SkipCauseSchema } from '@key-guides/model'

export function loadData() {
  const { cards, chapters, details, diagram, dates, search, planner } = loadKanon()
  return {
    cards,
    chapters,
    details,
    diagram,
    dates,
    search,
    planner,
    skipCauses: SkipCauseSchema.array().parse(loadSkipCauses()),
    savePoints: SavePointSchema.array().parse(loadSavePoints()),
    achievements: AchievementSchema.array().parse(loadAchievements()),
    editorial: EditorialBundleSchema.parse(loadEditorial()),
    buyingNotes,
  }
}

if (import.meta.main) {
  const data = loadData()
  mkdirSync('out', { recursive: true })
  writeFileSync('out/kanon.json', JSON.stringify(data))
  copyFileSync('../../LICENSE', 'out/license.txt')
  copyFileSync('../../data/steam/Kanon/acceptance.md', 'out/assessment.txt')
  const readme = readFileSync('../../README.md', 'utf8')
  const method = readme.match(/^## Reproduce the baseline[\s\S]*?(?=^## )/m)
  if (!method) throw new Error('Missing baseline instructions')
  writeFileSync('out/method.txt', method[0])
  const { cards, planner } = data
  console.log('Kanon Steam', planner.build, Object.keys(cards).length, 'cards,', planner.rows.length, 'planner states')
}
