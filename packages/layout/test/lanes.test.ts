import { expect, test } from 'vitest'
import type { SemanticNode } from '@key-guides/model'
import { layout } from '../src/index'

// Only the ordered topology matters here. Leaves stand in for clipped landings.
function graph(rows: [string, string[], number?][]) {
  const cards: Record<string, SemanticNode> = {}
  const group: Record<string, string[]> = {}
  const source = { scene: 'seen001', offset: 0 }
  const base = { section: 'view', title: { en: 'label', zh: 'label', ja: 'label' }, source }
  for (const [id, targets, events = 0] of rows) {
    const children = targets.map((_, index) => `${id}/${index}`)
    group[id] = targets
    cards[id] =
      id === 'gate'
        ? { ...base, id, semanticKind: 'condition', basis: ['clear', 1], children: [children[0]!, children[1]!] }
        : { ...base, id, semanticKind: 'choice-menu', date: '01-19', number: Number(id), children }
    children.forEach((child, index) => {
      const arm = { ...base, id: child, owner: id, next: targets[index]! }
      cards[child] =
        id === 'gate'
          ? { ...arm, semanticKind: 'condition-branch', passed: index === 0 }
          : { ...arm, semanticKind: 'choice-option', gain: 0, source: { ...source, index } }
    })
    for (let i = 0; i < events; i++) {
      const key = `event/${id}/${i}`
      cards[key] = {
        ...base,
        id: key,
        semanticKind: 'event',
        owner: id,
        guard: 'guard',
        source: { ...source, index: i },
      }
    }
  }
  for (const id of Object.values(group).flat()) {
    cards[id] ??= { ...base, id, semanticKind: 'ending', marker: null }
  }
  return { cards, diagram: { build: 1, groups: { view: group }, hidden: {} } }
}

const air = graph([
  ['gate', ['114', '105']],
  ['114', ['116', '115', '116']],
  ['115', ['116', '105']],
])
const kanon = graph([
  ['99', ['100', '101']],
  ['151', ['152', '152'], 1],
  ['95', ['96', '96']],
  ['89', ['90', '91'], 1],
  ['100', ['101', '101']],
])

function checkGeometry({ boxes, wires }: ReturnType<typeof layout>) {
  type Segment = { from: string; to: string; low: number; high: number }
  const lines = new Map<string, Segment[]>()
  for (const { from, to, port, path } of wires) {
    const a = boxes[from]!,
      b = boxes[to]!
    const count = wires.filter((w) => w.from === from).length
    const [start, ...steps] = path.slice(1).split(/ (?=[VH])/)
    let [x = NaN, y = NaN] = start!.split(' ').map(Number)
    expect([x, y]).toEqual([a.x + (a.width * (port + 1)) / (count + 1), a.y + a.height])
    for (const step of steps) {
      const horizontal = step.startsWith('H')
      const line = horizontal ? 'y=' + y : 'x=' + x
      const prev = horizontal ? x : y
      const next = Number(step.slice(1))
      const low = Math.min(prev, next),
        high = Math.max(prev, next)
      const segments = lines.get(line) ?? []
      for (const other of segments) {
        if (from === other.from || to === other.to) continue
        const shared = Math.min(high, other.high) - Math.max(low, other.low)
        expect(shared, `${line}: ${from}→${to} vs ${other.from}→${other.to}`).toBeLessThanOrEqual(0)
      }
      segments.push({ from, to, low, high })
      lines.set(line, segments)
      if (horizontal) x = next
      else y = next
    }
    expect([x, y]).toEqual([b.x + b.width / 2, b.y])
  }
}

test.each([
  ['AIR DREAM #114.3 → #116 and failed gate → #105', air],
  ['Kanon January 19 #99 and #151 with adjacent event annotations', kanon],
  [
    'swapped landings on coincident vertical ports',
    graph([
      ['1', ['b', 'a']],
      ['a', ['c', 'c']],
      ['b', ['c', 'c']],
    ]),
  ],
] as const)('%s', (_, { cards, diagram }) => {
  for (const options of [
    { cardWidth: 224, colGap: 32 },
    { cardWidth: 154, colGap: 16 },
  ]) {
    const draw = () =>
      layout(
        cards,
        diagram,
        'en',
        (card, _, width) => {
          expect(width).toBe(options.cardWidth)
          return 52 + card.id.length * 5.25
        },
        options,
      )
    const view = draw()
    expect(view).toEqual(draw())
    for (const card of Object.values(cards)) {
      if (!('children' in card)) continue
      const arms = view.wires.filter((wire) => wire.from === card.id)
      expect(arms.map(({ port, to }) => [port, to])).toEqual(card.children.map((id, index) => [index, id]))
      expect(arms.map((arm) => view.wires.find((wire) => wire.from === arm.to)?.to)).toEqual(
        diagram.groups.view[card.id],
      )
    }
    checkGeometry(view)
  }
})

test('two narrow options fit a 341 px viewport at full scale', () => {
  const { cards, diagram } = graph([['1', ['a', 'b']]])
  const view = layout(cards, diagram, 'en', () => 60, { cardWidth: 154, colGap: 16 })
  expect(view.width).toBeLessThanOrEqual(341)
  expect(view.boxes['1/1']!.x - view.boxes['1/0']!.x).toBe(170)
})

test('a simple join shares the last 12 pixels above the landing', () => {
  const { cards, diagram } = graph([['1', ['end', 'end']]])
  const view = layout(cards, diagram, 'en', () => 60)
  const end = view.boxes.end!
  const join = view.wires.filter((wire) => wire.to === 'end')
  expect(join).toHaveLength(2)
  for (const { path } of join) {
    expect(path.endsWith(` V${end.y - 12} H${end.x + end.width / 2} V${end.y}`)).toBe(true)
  }
  checkGeometry(view)
})
