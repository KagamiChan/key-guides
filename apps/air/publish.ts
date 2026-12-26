import type { Publication } from '@key-guides/compiler'
import type { EditorialBundle, Predicate, SemanticNode } from '@key-guides/model'
import { opportunities } from '@key-guides/planner'
export function buildGuidebook(publication: Publication, editorial: EditorialBundle) {
  const { cards, chapters, details, planner, guidebook } = publication
  const menus = Object.values(cards)
    .filter((c) => c.semanticKind === 'choice-menu')
    .map(({ id, section, date, number, title }) => ({ id, section, date, number, title }))
  const goals = Object.values(cards).filter((c) => c.semanticKind === 'ending' || c.semanticKind === 'event')
  const references: Record<string, SemanticNode> = {}
  function record(id: string, section: string) {
    const card = cards[id]!
    if (card.section !== section) references[id] = card
  }
  function predicate(p: Predicate, section: string) {
    if (p[0] === 'picked' || p[0] === 'carried') {
      record(p[1], section)
      record(p[1] + '/' + p[2], section)
    } else if (p[0] === 'not') predicate(p[1], section)
    else if (p[0] === 'and' || p[0] === 'or') for (const part of p.slice(1) as Predicate[]) predicate(part, section)
  }
  // Keep prompts and notes with their owner. Cross-section edges need only their landing labels.
  for (const card of Object.values(cards)) {
    if ('next' in card) record(card.next, card.section)
    if (card.semanticKind === 'condition') predicate(card.basis, card.section)
    if (card.semanticKind === 'event') {
      const visit = details.events.events[card.id.slice(6)]!.visit
      if (visit) record(visit, card.section)
    }
  }
  for (const { id } of menus) {
    cards[id] = Object.assign({ ...cards[id]! }, { note: details.notes[id], prompt: details.anchors[id]!.prompt })
  }
  for (const achievement of guidebook.achievements) {
    const item = publication.search.find((row) => row.id === achievement.exitId)
    if (item) item.aliases.push(...achievement.title)
  }
  return {
    ...guidebook,
    chapters,
    menus,
    goals,
    landings: references,
    warnings: opportunities(planner),
    events: details.events,
    manual: editorial.editions.flatMap((e) => e.links ?? []).find((l) => l.kind === 'manual')!,
  }
}
export type Guidebook = ReturnType<typeof buildGuidebook>
