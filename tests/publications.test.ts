import { expect, test } from 'vitest'
import { compile } from '@key-guides/compiler'
import { air } from '@key-guides/air'
import { kanon } from '@key-guides/kanon'
import { endingGuidance, replay, saveGuidance } from '@key-guides/core'

test('DREAM handoffs preserve both histories without adding a title unlock', () => {
  const { planner, sections, manifest } = compile(air)
  expect(manifest.calendar).toHaveLength(0)
  const { graph, handoff, guidance } = planner
  const source = handoff!.source
  const target = guidance.targets.find((t) => guidance.plans[t.plan].exit === source)!
  const witness = guidance.plans[target.plan].witness
  const fork = planner.saves.find((s) =>
    s.rows.some((i) => guidance.nodes[i].changes.carry && !guidance.nodes[i].changes.exits),
  )!
  const menu = sections.flatMap((s) => s.nodes).find((n) => n.kind === 'menu' && n.id === fork.menu)!
  if (menu.kind !== 'menu') throw Error('Missing menu')
  const row = fork.rows.find((i) => guidance.nodes[i].changes.carry && !guidance.nodes[i].changes.exits)!
  const { choices } = saveGuidance(planner, menu, row)
  expect(choices[0].outcomes.exits).toEqual(choices[1].outcomes.exits)
  expect(choices[0].outcomes.carry).not.toEqual(choices[1].outcomes.carry)
  const triple = sections.flatMap((s) => s.nodes).find((n) => n.id === 'seen501+292662')!
  if (triple.kind !== 'menu') throw Error('Missing three-way save')
  const three = planner.saves.find((s) => s.menu === triple.id)!
  const comparison = saveGuidance(planner, triple, three.rows[0])
  expect(comparison.choices.map((c) => c.option)).toEqual(triple.options)
  expect(comparison.choices[2].outcomes.exits).not.toEqual(comparison.choices[0].outcomes.exits)
  const both = planner.saves.find((s) => s.menu === 'seen241+205452')!
  expect(both.rows.some((i) => guidance.nodes[i].changes.carry && guidance.nodes[i].changes.exits)).toBe(true)
  const result = replay(graph, target.root, witness, handoff)
  expect(result.terminal).toBe(true)
  expect(graph.roots[result.nextRoot!].scene).toEqual(handoff!.scene)
  const nodes = sections.flatMap((s) => s.nodes)
  const endings = nodes.filter((n) => n.kind === 'ending')
  expect(endings).toHaveLength(15)
  expect(
    endings
      .filter((n) => !n.details.some((d) => d.source === 'derived' && d.fact.kind === 'marker'))
      .map((n) => n.id)
      .sort(),
  ).toEqual(['seen163+10550', 'seen203+255008', 'seen285+77772'])
  expect(
    nodes.filter((n) => n.kind === 'menu' && n.details.some((d) => d.source === 'derived' && d.fact.kind === 'prompt')),
  ).toHaveLength(106)
  expect(
    nodes
      .filter(
        (n) => n.kind === 'menu' && n.details.some((d) => d.source === 'derived' && d.fact.kind === 'unreachable'),
      )
      .map((n) => n.id),
  ).toEqual(['seen233+31358'])
  // These answers merge even though later storage checks can distinguish them.
  for (const [row, to] of [
    [508, 507],
    [543, 542],
  ])
    expect(graph.rows[row]).toEqual({ site: 'seen190+102110', children: [to, to, to] })
})

test('Kanon routes preserve clear history, scores and occurrence-specific edges', () => {
  const { planner, sections, manifest, search } = compile(kanon)
  const { graph } = planner
  const marker = sections.flatMap((s) => s.nodes).find((n) => n.kind === 'ending' && n.route === 'sayuri')!
  expect(marker.id).toBe('seen248+235764')
  expect(manifest.routes).toContainEqual(expect.objectContaining({ id: 'sayuri', parent: 'mai', section: 'mai' }))
  expect(planner.historyAxes.map((a) => [a.exit, a.roots])).toEqual([
    ['seen401+340446', [1, 3]],
    ['seen288+385918', [2, 3]],
  ])
  // The later prank check reads a distinction erased by all 250 rows.
  const merged = graph.rows.filter((r) => r.site === 'seen140+183112')
  expect(merged).toHaveLength(250)
  expect(merged.every((r) => r.children[0] === r.children[1])).toBe(true)
  expect(graph.rows[6873]).toEqual({ site: 'seen140+183112', children: [7341, 7341] })
  expect(manifest.exits).toHaveLength(11)
  expect(endingGuidance(planner, marker.id).map((p) => p.root)).toEqual([2, 3])
  const menus = sections.flatMap((s) => s.nodes).filter((n) => n.kind === 'menu')
  expect(menus.filter((n) => n.details.some((d) => d.source === 'derived' && d.fact.kind === 'prompt'))).toHaveLength(
    150,
  )
  expect(manifest.calendar.flatMap((d) => d.menus.map((m) => m.id)).sort()).toEqual(menus.map((n) => n.id).sort())
  expect(manifest.calendar.find((d) => d.day === 'unknown-30')?.menus.map((m) => m.id)).toEqual(
    [128970, 154606, 168092, 177128, 225202].map((offset) => 'seen288+' + offset),
  )
  const scored = graph.scores.findIndex((n) => n > 0)
  const parent = graph.rows.findIndex((r) => r.children.includes(scored))
  const site = graph.rows[parent].site
  const index = graph.rows[parent].children.indexOf(scored)
  const option = sections
    .flatMap((s) => s.nodes)
    .find((n) => n.kind === 'option' && n.menu === site && n.index === index)!
  expect(option.details).toContainEqual(
    expect.objectContaining({ fact: { kind: 'score', delta: graph.scores[scored] - graph.scores[parent] } }),
  )
  expect(search.documents.find((d) => d.id === option.id)?.text.en).toContain(option.label.en)
  const section = sections.find((s) => s.id === manifest.owners[option.id])!
  const transitions = [...section.edges, ...section.links].filter(
    (e) => e.from === option.id && e.rows?.includes(parent),
  )
  expect(transitions).toMatchObject([{ to: graph.rows[scored].site }])
  expect(manifest.achievements.every((a) => a.status === 'native_request_checked')).toBe(true)
})

test('game policy cannot override evidence or verified semantics', () => {
  for (const field of ['achievements', 'clearBits', 'routes', 'scoreRegister'])
    expect(() => compile({ ...kanon, [field]: [] })).toThrow(field)
})
