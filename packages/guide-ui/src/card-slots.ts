import { measureCard, type GuideNode } from '@key-guides/core'
import { m } from '@key-guides/web-kit/i18n'
import { kindLabel, type Guide } from './model.ts'

export function cardSlots(g: Guide, n: GuideNode) {
  const status = g.status.get(n.id)
  const locale = g.locale
  return {
    size: measureCard(n),
    title: g.label(n.id),
    kind: kindLabel(n.kind, locale),
    status,
    badge: status
      ? m[`ui_${status}`]({}, { locale })
      : n.kind === 'menu' && n.details.some((d) => d.source === 'derived' && d.fact.kind === 'fork')
        ? m.ui_save_points({}, { locale })
        : undefined,
  }
}
