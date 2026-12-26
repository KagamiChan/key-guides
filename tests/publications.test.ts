import { expect, test } from 'vitest'
import { compile } from '@key-guides/compiler'
import { air } from '@key-guides/air'
import { kanon } from '@key-guides/kanon'
import { endingGuidance, replay, possibleRoots, saveGuidance } from '@key-guides/core'

test('DREAM handoffs preserve both histories without adding a title unlock', () => {
  const { planner, sections, manifest } = compile(air)
  const { graph, handoff, guidance } = planner
  const source = handoff!.source
  const target = guidance.targets.find((t) => guidance.plans[t.plan].exit === source)!
  const witness = guidance.plans[target.plan].witness
  const fork = planner.saves.find((s) => s.rows.some((i) => guidance.nodes[i].effect === 'carry_fork'))!
  const menu = sections.flatMap((s) => s.nodes).find((n) => n.kind === 'menu' && n.id === fork.menu)!
  if (menu.kind !== 'menu') throw Error('Missing menu')
  const row = fork.rows.find((i) => guidance.nodes[i].effect === 'carry_fork')!
  const { choices } = saveGuidance(planner, menu, row)
  expect(choices[0].outcomes.exits).toEqual(choices[1].outcomes.exits)
  expect(choices[0].outcomes.carry).not.toEqual(choices[1].outcomes.carry)
  const result = replay(graph, target.root, witness, handoff)
  expect(result.terminal).toBe(true)
  expect(graph.roots[result.nextRoot!].scene).toEqual(handoff!.scene)
  expect(manifest.achievements.filter((a) => a.status === 'marked')).toHaveLength(12)
  const excluded = sections
    .flatMap((s) => s.nodes)
    .filter((n) => n.kind === 'condition_branch' && n.condition === 'seen163+280326')
  expect(excluded).toMatchObject([{ pass: true }])
  expect(new Set(sections.flatMap((s) => s.nodes.map((n) => n.kind))).size).toBe(6)
})

test('Kanon routes preserve clear history, scores and occurrence-specific edges', () => {
  const { planner, sections, manifest, search } = compile(kanon)
  const { graph } = planner
  const roots = possibleRoots(graph, graph.roots[0].scene, new Map([[2, true]]))
  const award = manifest.achievements.find((a) => a.apiKey === 'ACHIEVEMENT_011')
  if (award?.status !== 'marked') throw Error('Missing marker')
  expect(endingGuidance(planner, award.exit).map((p) => p.root)).toEqual(roots)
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
  expect(search.documents.find((d) => d.id === option.id)?.text).toEqual(option.label)
  const section = sections.find((s) => s.id === manifest.owners[option.id])!
  const transitions = [...section.edges, ...section.links].filter(
    (e) => e.from === option.id && e.rows?.includes(parent),
  )
  expect(transitions).toMatchObject([{ to: graph.rows[scored].site }])
  expect(manifest.achievements.some((a) => a.status === 'external')).toBe(true)
})
