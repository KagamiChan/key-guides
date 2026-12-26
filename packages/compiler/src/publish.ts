import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Diagram } from '@key-guides/model'
import type { Publication } from './index.ts'

// A drawing group can span sections. Keep each owner's ordered ports, including
// duplicate destinations, and only the hidden joins used by those ports.
function sectionDiagram({ diagram, cards }: Publication, section: string): Diagram {
  const groups: Diagram['groups'] = {}
  const hidden: Diagram['hidden'] = {}
  for (const [entry, group] of Object.entries(diagram.groups)) {
    for (const [id, links] of Object.entries(group)) {
      if (cards[id]!.section !== section) continue
      ;(groups[entry] ??= {})[id] = links
      for (const link of links) {
        const target = diagram.hidden[link]
        if (target) hidden[link] = target
      }
    }
  }
  return { build: diagram.build, groups, hidden }
}

export function emitPublication(bundle: Publication, outDir: string | URL) {
  const dir = typeof outDir === 'string' ? outDir : fileURLToPath(outDir)
  mkdirSync(join(dir, 'sections'), { recursive: true })
  const hash = createHash('sha256')
  function emit(file: string, data: unknown) {
    const json = JSON.stringify(data)
    hash.update(file).update('\0').update(json).update('\0')
    writeFileSync(join(dir, file), json)
  }

  const { policy, cards, planner, search, guidebook } = bundle
  const sections = bundle.chapters.flatMap((chapter) =>
    chapter.reading.map(({ section, title, entries, cards: ids }) => {
      const slice = Object.fromEntries(ids.map((id) => [id, cards[id]!]))
      emit(`sections/${section}.json`, { cards: slice, diagram: sectionDiagram(bundle, section) })
      return { id: section, chapter: chapter.id, title, entries }
    }),
  )
  emit('planner.json', planner)
  emit('search.json', search)
  emit('guidebook.json', guidebook)
  const nodes = Object.values(cards)
  const metadata = {
    game: policy.game,
    build: policy.build,
    locales: ['zh', 'en', 'ja'],
    sections,
    ...(bundle.dates && { dates: bundle.dates }),
    nodeToSection: Object.fromEntries(nodes.map((card) => [card.id, card.section])),
    counts: {
      cards: nodes.length,
      menus: nodes.filter((card) => card.semanticKind === 'choice-menu').length,
      options: nodes.filter((card) => card.semanticKind === 'choice-option').length,
      exits: nodes.filter((card) => card.semanticKind === 'ending').length,
    },
  }
  const digest = hash.update(JSON.stringify(metadata)).digest('hex')
  const manifest = { ...metadata, digest }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest))
  return manifest
}
