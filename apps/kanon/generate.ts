import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { buyingNotes, loadEditorial, loadKanon } from '@key-guides/kanon'
import { emitPublication } from '@key-guides/compiler'
import { EditorialBundleSchema } from '@key-guides/model'

export function loadData(publication = loadKanon()) {
  const {
    cards,
    chapters,
    details,
    diagram,
    dates,
    search,
    planner,
    guidebook: { skipCauses, savePoints, achievements },
  } = publication
  return {
    cards,
    chapters,
    details,
    diagram,
    dates,
    search,
    planner,
    skipCauses,
    savePoints,
    achievements,
    editorial: EditorialBundleSchema.parse(loadEditorial()),
    buyingNotes,
  }
}

if (import.meta.main) {
  const publication = loadKanon()
  const data = loadData(publication)
  emitPublication(publication, 'out/publication')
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
