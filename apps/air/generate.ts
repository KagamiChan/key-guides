import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { buyingGuide, loadAchievements, loadAir, loadEditorial, loadSavePoints, loadSkipCauses } from '@key-guides/air'
import { AchievementSchema, EditorialBundleSchema, SavePointSchema, SkipCauseSchema } from '@key-guides/model'

const { reading, search, ...bundle } = loadAir()
for (const row of search) {
  const prompt = bundle.details.anchors[row.id]?.prompt
  if (!prompt) continue
  for (const [i, locale] of (['zh', 'en', 'ja'] as const).entries()) {
    if (prompt[i]) row[locale].push(prompt[i])
  }
}
const guidebook = {
  skipCauses: SkipCauseSchema.array().parse(loadSkipCauses()),
  savePoints: SavePointSchema.array().parse(loadSavePoints()),
  achievements: AchievementSchema.array().parse(loadAchievements()),
  editorial: EditorialBundleSchema.parse(loadEditorial()),
  buyingGuide,
}
export type Guidebook = typeof guidebook
const out = new URL('./out/', import.meta.url)
mkdirSync(out, { recursive: true })
copyFileSync(new URL('../../LICENSE', import.meta.url), new URL('LICENSE.txt', out))
writeFileSync(new URL('air.json', out), JSON.stringify(bundle))
writeFileSync(new URL('search.json', out), JSON.stringify(search))
writeFileSync(new URL('guidebook.json', out), JSON.stringify(guidebook))
console.log('AIR', reading.build, Object.keys(bundle.cards).length, 'cards')
