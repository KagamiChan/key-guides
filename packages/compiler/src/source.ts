import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import {
  achievement,
  date,
  guideRef,
  guidance,
  hash,
  id,
  index,
  localized,
  plannerGraph,
  predicate,
  referencedTemplate,
  route,
  sectionId,
  skipCause,
} from '@key-guides/core'
import { verifyPlanner } from './verify.ts'

const gameId = z.string().regex(/^[a-zA-Z0-9-]+$/)
const policySchema = z.strictObject({
  game: gameId,
  evidenceHash: hash,
  sections: z
    .array(z.strictObject({ id: sectionId, chapter: id, label: localized.optional(), scenes: z.array(id).min(1) }))
    .min(1),
  routes: z.array(route),
  clearBits: z.record(id, index),
  catalogHash: hash,
  calendar: z.boolean(),
  achievements: z.array(achievement),
  saves: z.array(id),
  notes: z.array(z.strictObject({ section: sectionId, owner: guideRef, template: referencedTemplate })).optional(),
})
export type GamePolicy = z.infer<typeof policySchema>
const build = z.strictObject({
  game: id,
  app: index,
  build: index,
  schema: z.literal(1),
  sha256: hash,
  counts: z.record(id, index),
})
const factsSchema = z.strictObject({
  build,
  plannerGraph,
  guidance,
  missingGuardArms: z.array(id),
  unreachable: z.array(id),
  clearExits: z.array(id),
  terminals: z.array(z.strictObject({ site: id, marker: index.nullable(), exitId: index })),
  skipCauses: z.array(skipCause),
})
export type Facts = z.infer<typeof factsSchema>
const menusSchema = z.record(id, z.object({ date, options: z.array(localized).min(1), prompt: localized.optional() }))
// Select only consumed fields. The evidence digest binds the complete source and export.
const graphSchema = z.object({
  entries: z.array(
    z.object({
      scene: id,
      history: index.optional(),
      registers: z.record(id, index).optional(),
      carry: z.object({ source: id }).optional(),
    }),
  ),
  nodes: z.record(
    id,
    z.object({
      kind: id,
      scene: id,
      offset: index,
      predicate: predicate.optional(),
      yes: id.optional(),
      no: id.optional(),
      target: id.optional(),
      exitId: index.optional(),
      marker: index.optional(),
      options: z.array(z.object({ score: z.int().optional() })).optional(),
    }),
  ),
})
const vmSchema = z.object({
  game: id,
  app: index,
  build: index,
  sha256: hash,
  compiler: z.literal(1),
  program: z.array(z.unknown()),
  anchors: z.record(id, z.record(id, z.array(hash))),
  with_carry: z.object({ missing_guard_arms: z.array(id) }),
})
export function digest(data: unknown) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex')
}

export function readInputs(root: string, game: string) {
  gameId.parse(game)
  function json(file: string): unknown {
    return JSON.parse(readFileSync(join(root, file), 'utf8'))
  }
  const source = (name: string) => json('data/source/' + game + '/' + name + '.json')
  const all = z.record(id, z.unknown()).parse(json('formal/certified-facts.json'))
  return { build: source('build'), graph: source('graph'), menus: source('menus'), vm: source('vm'), facts: all[game] }
}

export function load(policy: GamePolicy, inputs: ReturnType<typeof readInputs>) {
  const config = policySchema.parse(policy)
  if (digest(config.achievements) !== config.catalogHash) throw Error('Steam catalog mismatch')
  const facts = factsSchema.parse(inputs.facts)
  const meta = build.parse(inputs.build)
  const vm = vmSchema.parse(inputs.vm)
  const graph = graphSchema.parse(inputs.graph)
  const menus = menusSchema.parse(inputs.menus)
  if (
    config.game !== meta.game ||
    !isDeepStrictEqual(meta, facts.build) ||
    vm.game !== meta.game ||
    vm.app !== meta.app ||
    vm.build !== meta.build ||
    vm.sha256 !== meta.sha256
  )
    throw Error('Lean build mismatch')
  const { nodes, entries } = graph
  const { rows, roots, scores } = facts.plannerGraph
  const carry = entries.find((e) => e.carry)
  const handoff = carry?.carry ? { source: carry.carry.source, scene: carry.scene } : undefined
  if (
    !isDeepStrictEqual(facts.missingGuardArms, vm.with_carry.missing_guard_arms) ||
    vm.program.length !== meta.counts.retainedInstructions
  )
    throw Error('VM inventory mismatch')
  for (const root of roots) {
    const entry = entries.find((e) => e.scene === root.scene && (e.carry || root.history === (e.history ?? 0)))
    if (
      !entry ||
      Object.keys(entry.registers ?? {}).length !== Object.keys(config.clearBits).length ||
      Object.entries(config.clearBits).some(
        ([reg, mask]) => entry.registers?.[reg] !== Number(Boolean(root.history & mask)),
      )
    )
      throw Error('Entry history mismatch')
  }
  for (const [site, menu] of Object.entries(menus)) {
    const n = nodes[site]
    if (n?.kind !== 'menu' || n.options?.length !== menu.options.length) throw Error('Invalid menu ' + site)
    for (const [i, labels] of menu.options.entries())
      for (const [lang, label] of Object.entries(labels)) {
        if (vm.anchors[site]?.[lang]?.[i] !== createHash('sha256').update(label).digest('hex'))
          throw Error('Label digest mismatch ' + site)
      }
  }
  for (const { site, marker, exitId } of facts.terminals) {
    const n = nodes[site]
    if (n?.kind !== 'exit' || n.exitId !== exitId || (n.marker ?? null) !== marker) throw Error('Exit mismatch ' + site)
  }
  const sites = new Set(rows.map((r) => r.site))
  if (
    !isDeepStrictEqual(
      Object.keys(menus)
        .filter((site) => !sites.has(site))
        .sort(),
      [...facts.unreachable].sort(),
    )
  )
    throw Error('Unreachable inventory mismatch')
  if (
    scores.length !==
    (Object.values(nodes).some((n) => n.options?.some((o) => o.score !== undefined)) ? rows.length : 0)
  )
    throw Error('Score inventory mismatch')
  if (
    facts.clearExits.length !== Object.keys(config.clearBits).length ||
    facts.clearExits.some(
      (site, i) => nodes[site]?.kind !== 'exit' || !Object.values(config.clearBits).includes(1 << i),
    )
  )
    throw Error('Clear history mismatch')
  for (const [i, { site, children }] of rows.entries()) {
    if (children.length ? menus[site]?.options.length !== children.length : nodes[site]?.kind !== 'exit')
      throw Error('Row mismatch ' + site)
    if (scores.length && children.some((j, p) => scores[j] !== scores[i] + nodes[site].options![p].score!))
      throw Error('Score mismatch ' + site)
  }
  for (const { target, root, when, bypasses } of facts.skipCauses) {
    if (!['gate', 'menu'].includes(nodes[target]?.kind) || !('not' in when))
      throw Error('Invalid skip target ' + target)
    const needs = when.not.child
    if (root === undefined) {
      const required = 'any' in needs && needs.any.children[0]
      const bypass = bypasses[0]
      if (
        !('any' in needs) ||
        needs.any.children.length !== 1 ||
        bypasses.length !== 1 ||
        !required ||
        !('observed' in required) ||
        !bypass ||
        !('observed' in bypass)
      )
        throw Error('Invalid guard cut')
      const { site, pass } = required.observed
      const gate = nodes[site]
      let next = pass ? gate?.yes : gate?.no
      const visited = new Set<string>()
      while (next && nodes[next]?.kind === 'set') {
        if (visited.has(next)) throw Error('Cyclic skip destination')
        visited.add(next)
        next = nodes[next].target
      }
      if (next !== target || bypass.observed.site !== site || bypass.observed.pass === pass)
        throw Error('Invalid skip target or bypass ' + target)
    } else if (
      !roots[root] ||
      !menus[target] ||
      !('all' in needs) ||
      [...needs.all.children, ...bypasses].some(
        (p) => !('picked' in p) || !menus[p.picked.site]?.options[p.picked.index],
      )
    )
      throw Error('Invalid scoped skip ' + target)
  }
  // The archive hash alone does not authenticate dates, VM rows or certificates.
  if (digest([inputs.build, inputs.graph, inputs.menus, inputs.vm, inputs.facts]) !== config.evidenceHash)
    throw Error('Unverified evidence bundle')
  verifyPlanner(facts, handoff)
  return { config, facts, nodes, menus, handoff }
}
export type Source = ReturnType<typeof load>
