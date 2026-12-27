import type { PublicationManifest } from '@key-guides/core'
import type { PublicationSource } from '@key-guides/web-kit/publication'
import type { Markdown } from '@key-guides/web-kit/discovery'
import { m } from '@key-guides/web-kit/i18n'
import { createGuide, entryNote, semanticBlocks, nodeTitle, type Guide, type Link } from './model.ts'
export { createGuide }

function escape(text: string) {
  return text.replace(/[\\`*_[\]<>#|!~&]/g, '\\$&').replaceAll('\n', ' ')
}
export function ChapterMarkdown(g: Guide, sectionId: string, origin: string) {
  const section = g.sections.find((s) => s.id === sectionId)!
  function inline(item: string | Link) {
    if (typeof item === 'string') return escape(item)
    const status = item.status ? ' (' + m[`ui_${item.status}`]({}, { locale: g.locale }) + ')' : ''
    return (
      '[' +
      escape(item.label + status) +
      '](' +
      new URL(g.href(item), origin).href.replaceAll('(', '%28').replaceAll(')', '%29') +
      ')'
    )
  }
  const lines = [
    '# ' + escape(g.titles.get(sectionId)!),
    '## ' + escape(m.ui_start_run({}, { locale: g.locale })),
    entryNote(g, sectionId).map(inline).join(''),
  ]
  for (const node of section.nodes) {
    lines.push('## ' + escape(nodeTitle(g, node)))
    for (const block of semanticBlocks(g, node)) {
      for (const line of block.lines) lines.push(line.map(inline).join(''))
      for (const { title, starts, steps } of block.examples ?? [])
        lines.push([escape(title + g.sep + starts), ...steps.map(inline)].join(' → '))
    }
  }
  return lines.join('\n\n') + '\n'
}

export function guideMarkdown(source: PublicationSource, manifest: PublicationManifest, origin: string): Markdown {
  return async (locale, section) => {
    const data = await source.planning(manifest)
    return ChapterMarkdown(createGuide(manifest, data.sections, locale, false, data.planner), section, origin)
  }
}
