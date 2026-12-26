import { createPublicationLoader, type Section } from '@key-guides/web-kit/publication'
const assets = import.meta.glob<string>('../out/publication/**/*.json', { query: '?raw', import: 'default' })
export const publication = createPublicationLoader(async (path) =>
  JSON.parse(await assets['../out/publication/' + path]!()),
)
export async function collectSections(ids: string[]): Promise<Section> {
  const parts = await Promise.all(ids.map(publication.section))
  const { build } = parts[0]!.diagram
  const diagram: Section['diagram'] = { build, groups: {}, hidden: {} }
  const cards: Section['cards'] = {}
  for (const part of parts) {
    Object.assign(cards, part.cards)
    Object.assign(diagram.hidden, part.diagram.hidden)
    for (const [id, group] of Object.entries(part.diagram.groups)) Object.assign((diagram.groups[id] ??= {}), group)
  }
  return { cards, diagram }
}
