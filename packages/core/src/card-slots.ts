import type { GuideNode } from './node-schema.ts'

export const continuationWidth = 160
export type CardSize = { width: number; height: number }
export type MeasureCard = (node: GuideNode) => CardSize
// Eight-pixel widths keep the incoming and outgoing port centers on
// distinct tracks. Compact choices reserve two extra lines for status.
export const measureCard: MeasureCard = (node) => {
  const phase = node.details.some((d) => d.source === 'derived' && d.fact.kind === 'phase')
  const units =
    (node.kind === 'condition' || phase ? 32 : 0) +
    Math.max(
      ...[...Object.values(node.label), ...(node.kind === 'ending' ? Object.values(node.full) : [])].map((text) =>
        [...text].reduce((n, c) => n + (c.codePointAt(0)! > 255 ? 2 : 1), 0),
      ),
    )
  const compact = node.kind === 'option' && units <= 24
  const width = node.kind === 'option' ? (compact ? 144 : 256) : node.kind === 'condition' ? 288 : 216
  return {
    width,
    height:
      (compact || node.kind === 'menu' ? 64 : 32) +
      24 * Math.ceil((units + (node.kind === 'option' ? 4 : 0)) / Math.floor((width - 32) / 9)),
  }
}
