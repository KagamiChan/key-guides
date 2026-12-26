# @key-guides/layout

Call `layout(cards, diagram, locale, measure, options)` with [compiled](../compiler/README.md) data. The measurement callback receives a card, locale and width and returns its unscaled border-box height, including badges. Rerun layout when those measurements change. `cardHeight` estimates height from the label and badge rows.

Cards default to 224 px wide with a 32 px column gap. Pass `{ cardWidth: 154, colGap: 16 }` for a compact chart. Supply the returned boxes, wires, width and height to the [chart canvas](../ui/README.md).

`restoreEdges(diagram)` resolves hidden joins while preserving answer order. Orthogonal lanes share a landing at a common destination. Event annotations occupy space beside an option without adding a playable path.
