import { deepStrictEqual, ok } from 'node:assert/strict'
import { successors, type Catalog, type Pick, type Predicate } from '@key-guides/model'
import type { GamePolicy } from './index.ts'

function keys(actual: object, expected: string[], label: string) {
  deepStrictEqual(Object.keys(actual).sort(), [...expected].sort(), label)
}

export function checkCatalog(c: Catalog, policy: GamePolicy) {
  const { graph, anchors, notes, events, verification: report } = c
  const audit = c['source-audit']
  const { nodes } = graph
  for (const source of [graph, audit, report, c.references, c.diagram]) {
    ok(source.build === policy.build, 'Build mismatch')
  }
  ok(
    report.game === policy.game && audit.game === policy.game && audit.sha256 === policy.sha256,
    'Steam identity mismatch',
  )
  keys(events.sections, policy.sections, 'Unknown section')
  deepStrictEqual(
    policy.chapters.flatMap((chapter) => chapter.sections),
    policy.sections,
    'Chapter order',
  )
  deepStrictEqual(events.routes, policy.routes)
  const menus = [],
    gates = [],
    endings = []
  for (const [site, node] of Object.entries(nodes)) {
    ok(events.sections[node.section], `Missing section at ${site}`)
    for (const dst of successors(node)) ok(nodes[dst], `Missing child ${dst}`)
    if ('test' in node) gates.push(site)
    else if ('options' in node) menus.push(site)
    else endings.push(site)
  }
  for (const table of [anchors, notes, report.optionWitnessIndexes]) keys(table, menus, 'Menu inventory')
  for (const table of [events.terminals, report.exitWitnessIndexes]) keys(table, endings, 'Exit inventory')
  keys(c.conditions, gates, 'Condition inventory')
  keys(
    report.gateWitnessIndexes,
    gates.flatMap((k) => [k + ':True', k + ':False']),
    'Gate witnesses',
  )
  keys(report.eventWitnessIndexes, Object.keys(events.events), 'Event witnesses')
  ok(
    report.exits === endings.length && report.guardArms === Object.keys(report.guardWitnessIndexes).length,
    'Incorrect verification counts',
  )

  function checkPick([site, index]: Pick) {
    ok(anchors[site]?.options[index], `Invalid answer ${site}/${index}`)
  }
  function checkTest(test: Predicate) {
    switch (test[0]) {
      case 'picked':
      case 'carried':
        checkPick([test[1], test[2]])
        break
      case 'visited':
        ok(anchors[test[1]], 'Unknown menu')
        break
      case 'score':
        ok(policy.scoreRegister, 'Unexpected score')
        break
      case 'clear':
        ok(policy.clearBits[test[1]], 'Unknown clear bit')
        break
      case 'not':
        checkTest(test[1])
        break
      default: {
        const [, ...terms] = test
        terms.forEach(checkTest)
      }
    }
  }
  for (const node of Object.values(nodes)) if ('test' in node) checkTest(node.test)
  let options = 0
  for (const site of menus) {
    const anchor = anchors[site]!
    const count = successors(nodes[site]!).length
    options += count
    ok(
      anchor.build === policy.build &&
        anchor.options.length === count &&
        notes[site]!.options.length === count &&
        report.optionWitnessIndexes[site]!.length === count,
      `Incorrect menu at ${site}`,
    )
    if ('promptDigests' in anchor) ok(anchor.promptOffsets.length === anchor.promptDigests.length)
    if ('promptByPick' in anchor) {
      const { menu, offsets } = anchor.promptByPick
      ok(anchors[menu]?.options.length === offsets.length)
      deepStrictEqual(new Set(offsets), new Set(anchor.promptOffsets))
    }
  }
  ok(options === report.options, 'Option count mismatch')
  for (const { entries } of Object.values(events.sections)) for (const entry of entries) ok(nodes[entry])
  for (const item of [...Object.values(notes), ...Object.values(events.terminals)]) {
    for (const gate of item.checkGates ?? []) ok(c.conditions[gate], `Unknown gate ${gate}`)
  }
  for (const [exit, terminal] of Object.entries(events.terminals)) {
    for (const [from, cases] of Object.entries(terminal.retryBySource ?? {})) {
      ok(successors(nodes[from]!).includes(exit), 'Incorrect recovery source')
      for (const retry of cases) {
        retry.steps.forEach(checkPick)
        if (retry.when) checkTest(retry.when)
      }
    }
  }
  for (const event of Object.values(events.events)) {
    checkPick([event.menu, event.pick])
    event.prior?.forEach(checkPick)
    if (event.exclude) checkPick(event.exclude)
    if (event.visit) ok(anchors[event.visit])
    if (event.relatedEvent) ok(events.events[event.relatedEvent])
    ok(Object.hasOwn(report.guardWitnessIndexes, event.guard), 'Unwitnessed event guard')
  }
  for (const [plans, indexes] of [
    [c.goals, report.goalWitnessIndexes],
    [c['event-goals'], report.eventPlanWitnessIndexes],
  ] as const) {
    keys(plans, policy.roots, 'Plan roots')
    keys(indexes, policy.roots, 'Witness roots')
    for (const root of policy.roots) keys(plans[root]!, Object.keys(indexes[root]!), 'Plan inventory')
  }
  function checkIndexes(value: number | object) {
    if (typeof value === 'number') ok(value < report.executableWitnesses, 'Witness out of range')
    else Object.values(value).forEach(checkIndexes)
  }
  for (const [name, value] of Object.entries(report)) {
    if (name.endsWith('Indexes') && typeof value === 'object') checkIndexes(value)
  }
}
