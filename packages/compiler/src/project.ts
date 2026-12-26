import { localized, semanticNodeSchema, successors, type Catalog, type SemanticNode } from '@key-guides/model'
import type { GamePolicy } from './index.ts'

function source(site: string) {
  const [scene, offset] = site.split('+')
  return { scene: scene!, offset: Number(offset) }
}

export function project(c: Catalog, policy: GamePolicy, numbers: Record<string, number>) {
  const { nodes } = c.graph
  const cards: Record<string, SemanticNode> = {}
  const order: string[] = []
  const seen = new Set<string>()
  function visit(id: string) {
    if (seen.has(id)) return
    seen.add(id)
    for (const child of successors(nodes[id]!).toReversed()) visit(child)
    order.push(id)
  }
  Object.values(c.graph.entries).toReversed().forEach(visit)
  const entries = Object.entries(c.events.events)
  function add(card: SemanticNode) {
    cards[card.id] = semanticNodeSchema.parse(card)
  }
  for (const id of order.reverse()) {
    const node = nodes[id]!
    const { section } = node
    if ('test' in node) {
      const children: [string, string] = [id + '/yes', id + '/no']
      add({ semanticKind: 'condition', id, section, title: localized(c.conditions[id]!), basis: node.test, children })
      for (const [index, next] of [node.yes, node.no].entries()) {
        const passed = index === 0
        add({
          semanticKind: 'condition-branch',
          id: children[index]!,
          section,
          owner: id,
          next,
          passed,
          title: passed ? { zh: '满足', en: 'Met', ja: '成立' } : { zh: '未满足', en: 'Not met', ja: '不成立' },
        })
      }
    } else if ('options' in node) {
      const anchor = c.anchors[id]!
      const children = node.options.map((_, index) => `${id}/${index}`)
      add({
        semanticKind: 'choice-menu',
        id,
        section,
        title: localized(c.notes[id]!.title),
        number: numbers[id]!,
        source: source(id),
        date: anchor.date,
        children,
      })
      node.options.forEach((next, index) => {
        add({
          semanticKind: 'choice-option',
          id: children[index]!,
          owner: id,
          section,
          next,
          source: { ...source(id), index },
          title: localized(anchor.options[index]!),
          gain: node.score?.[index] ?? 0,
        })
      })
      for (const [key, event] of entries)
        if (event.menu === id) {
          add({
            semanticKind: 'event',
            id: 'event/' + key,
            section,
            owner: id,
            guard: event.guard,
            title: localized(event.title),
            source: { ...source(id), index: event.pick },
          })
        }
    } else {
      add({
        semanticKind: 'ending',
        id,
        section,
        source: source(id),
        marker: node.marker,
        title: localized(c.events.terminals[id]!.title),
        ...(node.marker && { achievement: 'ACHIEVEMENT_' + String(node.marker).padStart(3, '0') }),
      })
    }
  }
  const chapters = policy.chapters.map((chapter) => ({
    ...chapter,
    reading: chapter.sections.map((section) => ({
      section,
      title: localized(c.events.sections[section]!.title),
      entries: c.events.sections[section]!.entries,
      cards: Object.values(cards)
        .filter((card) => card.section === section)
        .map((card) => card.id),
    })),
  }))
  const search = Object.values(cards).map((card) => {
    const owner = 'owner' in card ? card.owner : card.id
    const menu = cards[owner]!
    const section = localized(c.events.sections[card.section]!.title)
    const chapter = policy.chapters.find((item) => item.sections.includes(card.section))!
    const aliases = [card.id, card.section, chapter.id, ...chapter.aliases]
    if (menu.semanticKind === 'choice-menu') {
      aliases.push('#' + menu.number, 'Q' + menu.number, menu.date)
      if (card.semanticKind === 'choice-option') aliases.push(`#${menu.number}.${card.source.index + 1}`)
    }
    const prompt = c.anchors[card.id]?.prompt
    const terms = (locale: keyof typeof section, index: number) => {
      const fields = [card.title[locale], menu.title[locale], section[locale]]
      const text = prompt?.[index]
      if (text) fields.push(text)
      return fields
    }
    return { id: card.id, aliases: [...new Set(aliases)], zh: terms('zh', 0), en: terms('en', 1), ja: terms('ja', 2) }
  })
  return { cards, chapters, search }
}
