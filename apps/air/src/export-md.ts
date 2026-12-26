import { chapterName, chapters, details, editorial, initial, savePoints } from './catalog'
import type { Copy } from './copy'
import { buildNodes } from './nodes'

export function exportMarkdown(t: Copy) {
  const nodes = buildNodes(t, { ...initial, spoilers: true })
  const blocks = [
    `# AIR · ${t.title}`,
    `> **${t.text(['核验范围', 'Verification scope', '検証範囲'])}**\n>\n` +
      editorial.about.verification.map(({ label, value }) => `> - ${t.text(label)} · ${t.text(value)}`).join('\n'),
    t.access,
    t.order,
    t.welcome,
    t.saveNote,
  ]

  for (const chapter of chapters) {
    blocks.push(`## ${chapterName(chapter, t)}`)
    for (const part of chapter.reading) {
      const section = details.events.sections[part.section]!
      blocks.push(`### ${part.title[t.locale]}`)
      blocks.push(t.text(section.summary))
      if (section.outcome) blocks.push(t.text(section.outcome))

      for (const id of part.cards) {
        const node = nodes.get(id)!
        switch (node.kind) {
          case 'choice-menu': {
            blocks.push(`#### ${node.title}`)
            const save = savePoints.find((point) => point.menu === id)
            if (save) blocks.push(`> **${t.savePoint} · ${t.text(save.title)}**\n>\n> ${t.text(save.purpose)}`)
            if (node.note?.title) blocks.push(`> ${node.note.title}`)
            if (node.note?.hint) blocks.push(node.note.hint)
            blocks.push(
              node.options
                .map((option) => {
                  const branch = save?.branches.find((b) => b.pick === option.index)
                  const result = nodes.get(option.id)!.note!.outcome
                  return (
                    `${option.index + 1}. **${option.label}** — ${result}` +
                    (branch ? ` → ${t.text(branch.leadsTo)}` : '')
                  )
                })
                .join('\n'),
            )
            blocks.push(node.note!.outcome)
            break
          }
          case 'condition':
            blocks.push(`**${t.condition} · ${node.title}**`, node.branches.map((b) => '- ' + b.label).join('\n'))
            break
          case 'event':
            blocks.push(`**${t.event} · ${node.title}**`, node.description)
            if (node.note) blocks.push(node.note.outcome)
            break
          case 'ending':
            blocks.push(`**${t.ending} · ${node.title}**`, node.summary)
            break
        }
      }
    }
  }
  return blocks.join('\n\n') + '\n'
}
