import type { GuideNode } from './node-schema.ts'

export const continuationWidth = 160
export type CardSize = { width: number; height: number }
export type MeasureCard = (node: GuideNode) => CardSize
// Only the title slot wraps. Detail content never participates in chart geometry.
export const measureCard: MeasureCard = (node) => {
  const width = node.kind === 'option' ? 256 : 216
  const units = Math.max(
    ...Object.values(node.label).map((text) => [...text].reduce((n, c) => n + (c.codePointAt(0)! > 255 ? 2 : 1), 0)),
  )
  return { width, height: 32 + 24 * Math.ceil(units / Math.floor((width - 32) / 9)) }
}
