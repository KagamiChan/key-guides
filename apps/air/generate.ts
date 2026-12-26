import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { compile } from '@inlang/paraglide-js'
import { buyingGuide, loadAir, loadEditorial, type Triple } from '@key-guides/air'
import { emitPublication } from '@key-guides/compiler'
import { EditorialBundleSchema } from '@key-guides/model'
import { buildGuidebook } from './publish.ts'
import { LANGS } from '@key-guides/web-kit/i18n'

await compile({
  project: import.meta.dirname + '/project.inlang',
  outdir: import.meta.dirname + '/src/paraglide',
  outputStructure: 'locale-modules',
  strategy: ['baseLocale'],
  emitTsDeclarations: true,
})

// Index the same sections that readers see in MDX for multilingual search and verification.
function prose(page: string) {
  const columns = LANGS.map((lang) => {
    const source = readFileSync(new URL('./src/content/' + page + '.' + lang + '.mdx', import.meta.url), 'utf8')
    return [...source.matchAll(/<section>\s+## ([^\r\n]+)\s+([\s\S]*?)\s*<\/section>/g)]
  })
  if (columns.some((rows) => rows.length !== columns[0]!.length)) throw Error('Unmatched headings in ' + page)
  return columns[0]!.map((_, i) => ({
    heading: columns.map((rows) => rows[i]![1]!) as Triple,
    body: columns.map((rows) => rows[i]![2]!) as Triple,
  }))
}
const editorial = EditorialBundleSchema.parse(loadEditorial(prose('intro'), prose('about')))
export const publication = loadAir()
const book = buildGuidebook(publication, editorial)
const { cards, planner } = publication
const out = new URL('./out/', import.meta.url)
emitPublication({ ...publication, guidebook: book }, new URL('publication/', out))
copyFileSync(new URL('../../LICENSE', import.meta.url), new URL('LICENSE.txt', out))
writeFileSync(new URL('editorial.json', out), JSON.stringify({ editorial, buyingGuide }))
console.log('AIR', planner.build, Object.keys(cards).length, 'cards')
