import { deepStrictEqual, ok } from 'node:assert/strict'
import { expect, test } from 'vitest'
import { semanticNodeSchema, successors, type SemanticNode } from '@key-guides/model'
import { opportunities, plan, replay } from '@key-guides/planner'
import { cardHeight, layout, restoreEdges } from '@key-guides/layout'
import { compile, exportPlanner, readCatalog, type Bundle } from '../src/index.ts'

export function contracts(bundle: Bundle) {
  const { cards, policy, planner, reading, diagram, search } = bundle
  const c = readCatalog(policy)
  test('publishes exactly six strict kinds, stable indexed ports and balanced aliases', () => {
    const counts = Object.values(cards).reduce<Record<string, number>>((t, card) => {
      t[card.semanticKind] = (t[card.semanticKind] ?? 0) + 1
      return t
    }, {})
    expect(counts).toEqual({
      'choice-menu': Object.keys(c.anchors).length,
      'choice-option': c.verification.options,
      condition: Object.keys(c.conditions).length,
      'condition-branch': Object.keys(c.conditions).length * 2,
      ending: c.verification.exits,
      event: Object.keys(c.events.events).length,
    })
    expect(semanticNodeSchema.safeParse({ ...Object.values(cards)[0], summary: 'prose' }).success).toBe(false)
    expect(search.every((s) => s.zh.length === s.en.length && s.en.length === s.ja.length)).toBe(true)
    expect(new Set(bundle.chapters.flatMap((ch) => ch.reading.flatMap((s) => s.cards)))).toEqual(
      new Set(Object.keys(cards)),
    )
    expect(JSON.parse(exportPlanner(planner))).toEqual({ version: 1, ...planner })
  })

  test('all admitted roots agree with forward replay and exact shortest and mandatory picks', () => {
    for (const root of policy.roots) {
      const start = replay(planner, root, [])
      for (const exit of Object.keys(c.events.terminals)) {
        const expected = c.goals[root]![exit]
        const { result, keep } = plan(planner, start, exit)[0]!
        if (!expected) {
          expect(result).toBeNull()
          continue
        }
        expect(keep).toBe(0)
        deepStrictEqual(result?.witness, expected.witness)
        deepStrictEqual(result?.required, expected.required)
        expect(result!.replaceable.length).toBe(expected.witness.length - expected.required.length)
        const run = replay(planner, root, result!.witness)
        expect(planner.rows[run.contexts[0]!.state]!.site).toBe(exit)
      }
    }
    expect(opportunities(planner)).toEqual(c.opportunities)
  }, 30000)

  test('shortest event plans retain ordered prerequisites, exclusions and chapter boundaries', () => {
    for (const root of policy.roots) {
      const start = replay(planner, root, [])
      for (const id of Object.keys(c.events.events)) {
        const target = c['event-goals'][root]![id]
        const { result } = plan(planner, start, id)[0]!
        expect(result?.witness.length, root + '/' + id).toBe(target?.witness.length)
        if (!result) continue
        const { handoff, witness, exit } = result
        if (handoff) {
          const before = replay(planner, root, witness.slice(0, handoff.after))
          expect(planner.rows[before.contexts[0]!.state]!.carry).toBe(handoff.root)
        }
        const after = replay(planner, handoff?.root ?? root, witness.slice(handoff?.after ?? 0))
        expect(planner.rows[after.contexts[0]!.state]!.site).toBe(exit)
      }
    }
  }, 30000)

  test('display mutations cannot change decisions, ports or search result identities', () => {
    const translated = structuredClone(c)
    for (const item of [
      ...Object.values(translated.notes),
      ...Object.values(translated.events.terminals),
      ...Object.values(translated.events.events),
      ...Object.values(translated.events.sections),
    ]) {
      item.title.fill('same')
    }
    for (const title of Object.values(translated.conditions)) title.fill('same')
    const other = compile(policy, translated)
    expect(other.search.map((s) => s.id)).toEqual(search.map((s) => s.id))
    expect(other.search).not.toEqual(search)
    expect(exportPlanner(other.planner) === exportPlanner(planner)).toBe(true)
    expect(other.reading).toEqual(reading)
  }, 30000)

  test('hidden joins restore every ordered destination including duplicates', () => {
    const restored = restoreEdges(diagram)
    for (const [id, node] of Object.entries(reading.nodes)) deepStrictEqual(restored[id] ?? [], successors(node))
    for (const lang of ['zh', 'en', 'ja'] as const) {
      const measure = (card: SemanticNode, locale: typeof lang, width: number) => {
        ok(width === 224 && locale === lang)
        return cardHeight(19.6 * Math.ceil(card.title[locale].length / 10), 22)
      }
      const view = layout(cards, diagram, lang, measure)
      deepStrictEqual(view, layout(cards, diagram, lang, measure))
      const right = new Map<number, number>()
      for (const box of Object.values(view.boxes)) {
        ok(box.x >= (right.get(box.y) ?? 0))
        right.set(box.y, box.x + box.width)
        ok(box.height === measure(cards[box.id]!, lang, 224))
      }
      for (const wire of view.wires) {
        const from = view.boxes[wire.from]!,
          to = view.boxes[wire.to]!
        ok(from.y + from.height < to.y)
      }
      for (const [id, links] of Object.entries(restored)) {
        const arms = view.wires.filter((w) => w.from === id)
        deepStrictEqual(
          arms.map((arm) => view.wires.find((w) => w.from === arm.to)!.to),
          links,
        )
      }
    }
  })

  test('rejects stale fields, missing children and out-of-range answers', () => {
    expect(() => compile(policy, { ...c, override: true })).toThrow()
    const broken = structuredClone(c)
    const menu = Object.values(broken.graph.nodes).find((n) => 'options' in n)!
    menu.options[0] = 'seen999+9999'
    expect(() => compile(policy, broken)).toThrow(/Missing child/)
    const event = Object.values(c.events.events)[0]!
    const invalid = structuredClone(c)
    Object.values(invalid.events.events)[0]!.pick = c.anchors[event.menu]!.options.length
    expect(() => compile(policy, invalid)).toThrow(/Invalid answer/)
    const changed = structuredClone(c)
    const answers = Object.values(changed.anchors)[0]!.options
    answers.reverse()
    expect(() => compile(policy, changed)).toThrow(/answer order/)
  }, 20000)
}
