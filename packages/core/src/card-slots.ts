import type { GuideNode } from './node-schema.ts'

export const continuationWidth = 160
export type CardSize = { width: number; height: number }
export type MeasureCard = (node: GuideNode) => CardSize
// Eight-pixel widths keep the incoming and outgoing port centers on
// distinct tracks. Compact choices reserve two extra lines for status.
export const measureCard: MeasureCard = (node) => {
  const units = Math.max(
    ...Object.values(node.label).map((text) => [...text].reduce((n, c) => n + (c.codePointAt(0)! > 255 ? 2 : 1), 0)),
  )
  const compact = node.kind === 'option' && units <= 24
  const width = node.kind === 'option' ? (compact ? 144 : 256) : 216
  return { width, height: (compact ? 64 : 32) + 24 * Math.ceil(units / Math.floor((width - 32) / 9)) }
}
