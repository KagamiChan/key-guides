import { copyFileSync, writeFileSync } from 'node:fs'
import { buyingGuide, loadAir, loadEditorial } from '@key-guides/air'
import { emitPublication } from '@key-guides/compiler'
import { EditorialBundleSchema } from '@key-guides/model'

const publication = loadAir()
const {
  reading,
  search,
  guidebook: { skipCauses, savePoints, achievements },
  ...bundle
} = publication
const guidebook = {
  skipCauses,
  savePoints,
  achievements,
  editorial: EditorialBundleSchema.parse(loadEditorial()),
  buyingGuide,
}
export type Guidebook = typeof guidebook
const out = new URL('./out/', import.meta.url)
emitPublication(publication, new URL('publication/', out))
copyFileSync(new URL('../../LICENSE', import.meta.url), new URL('LICENSE.txt', out))
writeFileSync(new URL('air.json', out), JSON.stringify(bundle))
writeFileSync(new URL('search.json', out), JSON.stringify(search))
writeFileSync(new URL('guidebook.json', out), JSON.stringify(guidebook))
console.log('AIR', reading.build, Object.keys(bundle.cards).length, 'cards')
