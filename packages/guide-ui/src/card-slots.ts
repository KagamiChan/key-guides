import { measureCard, speakerName, type GuideNode } from '@key-guides/core'
import { m } from '@key-guides/web-kit/i18n'
import { menuDate, kindLabel, type Guide } from './model.ts'

export function cardSlots(g: Guide, n: GuideNode) {
  const status = g.status.get(n.id)
  const locale = g.locale
  let title = g.label(n.id)
  const phase = n.details.find((d) => d.source === 'derived' && d.fact.kind === 'phase')
  if (phase?.source === 'derived' && phase.fact.kind === 'phase') {
    const { basis } = g.stages.get(phase.fact.partition)!.step
    if (basis.kind === 'phase')
      title += g.sep + (basis.phase === 'secondSearch' ? m.ui_search_phase : m.ui_visit_phase)({}, { locale })
  }
  if (n.kind === 'menu' && /^#\d+$/.test(title)) {
    const prompt = n.details.find((d) => d.source === 'derived' && d.fact.kind === 'prompt')
    const speaker =
      prompt?.source === 'derived' && prompt.fact.kind === 'prompt' ? speakerName(prompt.fact.text[g.key]) : undefined
    const preview = [...g.nodes.get(n.options[0])!.label[g.key]]
    const locator = speaker ?? (preview.length > 14 ? preview.slice(0, 14).join('').trimEnd() + '…' : preview.join(''))
    title += g.sep + locator
  }
  return {
    size: measureCard(n),
    title,
    kind: n.kind === 'menu' ? menuDate(g, n) : kindLabel(n.kind, locale),
    status,
    badge: status ? m[`ui_${status}`]({}, { locale }) : undefined,
  }
}
