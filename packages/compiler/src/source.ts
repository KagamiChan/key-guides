import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import {
  date,
  eventGoal,
  gallerySummary,
  externalGaps,
  chapterUnlock,
  decision,
  displayPath,
  pick,
  conditionPartition,
  plannerArtifact,
  guidance,
  hash,
  historyAxis,
  handoff as handoffSchema,
  id,
  index,
  localized,
  plannerGraph,
  predicate,
  certifiedEntrance,
  conditionAudit,
} from '@key-guides/core'
import { bindings, gameId } from './bindings.ts'
import { digest, currentCertificate, parseJson, verifierInputs } from './certificate.ts'

const policySchema = z.strictObject({ game: gameId, calendar: z.boolean() })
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
  paths: z.array(displayPath),
  events: z.array(eventGoal),
  guidance,
  saves: plannerArtifact.shape.saves,
  missingGuardArms: z.array(id),
  unreachable: z.array(id),
  historyAxes: z.array(historyAxis),
  gaps: externalGaps,
  chapterUnlocks: z.array(chapterUnlock),
  gallery: gallerySummary,
  terminals: z.array(
    z.strictObject({ site: id, markerOnAllPaths: index.nullable(), clear: index.nullable(), exitId: index }),
  ),
  skipCauses: z.array(certifiedEntrance),
  conditionAudit: z.array(conditionAudit),
  conditions: z.array(conditionPartition),
  afterAnswers: z.array(z.strictObject({ menu: id, index, at: id })),
  phaseArms: z.array(z.strictObject({ pick, stage: id, search: z.boolean(), later: z.boolean(), firstMenu: id })),
  splits: z.array(decision.extend({ pick })),
  counterTests: z.array(
    z.strictObject({
      site: id,
      register: index,
      effect: z.enum(['consume', 'award', 'trigger', 'contrast', 'branch']),
      join: id,
    }),
  ),
  handoff: handoffSchema.nullable(),
})
export type Facts = z.infer<typeof factsSchema>
const menusSchema = z.record(
  id,
  z.strictObject({
    date,
    messages: z.array(z.strictObject({ offset: index, serial: index, sha256: hash })).optional(),
    options: z.array(localized).min(1),
    prompt: localized.optional(),
  }),
)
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
      register: index.optional(),
      predicate: predicate.optional(),
      yes: id.optional(),
      no: id.optional(),
      target: id.optional(),
      continuation: id.optional(),
      exitId: index.optional(),
      marker: index.optional(),
      options: z.array(z.object({ score: z.int().optional(), target: id })).optional(),
    }),
  ),
})
const vmSchema = z.object({
  game: id,
  app: index,
  build: index,
  sha256: hash,
  compiler: z.literal(1),
  program: z.array(z.tuple([id, index, index, z.unknown(), index])),
  markers: z.array(z.tuple([id, index, index])),
  anchors: z.record(id, z.record(id, z.array(hash))),
  with_carry: z.object({ guard_arms: index, missing_guard_arms: z.array(id) }),
})
export function readInputs(root: string, game: string) {
  gameId.parse(game)
  const { files, hash } = verifierInputs(root)
  const json = (file: string) => parseJson(readFileSync(join(root, file), 'utf8'))
  const source = (name: string) => parseJson(files.get('data/source/' + game + '/' + name + '.json')!)
  const all = json('formal/certified-facts.json')
  if (!currentCertificate(all, hash)) throw Error('Stale Lean export. Run pnpm certify.')
  const locale = (key: string) => json('data/locales/' + game + '/' + key + '.json')
  return {
    build: source('build'),
    graph: source('graph'),
    menus: source('menus'),
    vm: source('vm'),
    facts: (all as Record<string, unknown>)[game],
    guide: json('data/semantics/' + game + '/guide.json'),
    locales: { zh: locale('zh-CN'), en: locale('en'), ja: locale('ja') },
    inventory: json('data/evidence/' + game + '/events.json'),
    provenance: json('data/evidence/' + game + '/provenance.json'),
    catalog: json('data/evidence/' + game + '/catalog.json'),
    admission: json('data/evidence/' + game + '/admission.json'),
    native: json('data/evidence/' + game + '/native.json'),
  }
}

export function load(policy: GamePolicy, inputs: ReturnType<typeof readInputs>) {
  const config = policySchema.parse(policy)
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
  const handoff = facts.handoff ?? undefined
  if (
    entries.filter((e) => e.carry).length !== Number(!!handoff) ||
    (handoff &&
      (handoff.source !== carry?.carry?.source ||
        handoff.scene !== carry.scene ||
        !menus[handoff.heardPick[0]]?.options[handoff.heardPick[1]]))
  )
    throw Error('Unverified chapter link')
  if (config.game === 'AIR') {
    const { starts, registers } = z
      .object({ starts: z.array(id).length(4), registers: z.array(index).length(5) })
      .parse(inputs.admission)
    // The title selector tests the latest clear first, then the three DREAM clears together.
    const groups = [registers.slice(2), [registers[1]], [registers[0]]]
    if (
      !isDeepStrictEqual(
        facts.chapterUnlocks,
        groups.map((flags, i) => ({ scene: starts[i + 1], flags })),
      ) ||
      registers.some((k) => facts.terminals.filter((t) => t.clear === k).length !== 1)
    )
      throw Error('Chapter admission mismatch')
  } else if (facts.chapterUnlocks.length) throw Error('Unexpected chapter admission')
  if (
    !isDeepStrictEqual(facts.missingGuardArms, vm.with_carry.missing_guard_arms) ||
    vm.program.length !== meta.counts.retainedInstructions
  )
    throw Error('VM inventory mismatch')
  const axes = facts.historyAxes
  const tests = vm.program.filter((r) => r[2] === 0x113)
  if (tests.length * 2 !== vm.with_carry.guard_arms + facts.missingGuardArms.length)
    throw Error('Incomplete guard arms')
  if (new Set(vm.markers.map((m) => m[2])).size !== vm.markers.length) throw Error('Duplicate marker')
  const story = vm.markers.map((m) => m[2]).sort((a, b) => a - b)
  const { trophies } = z
    .object({
      game: z.literal(meta.game),
      build: z.literal(meta.build),
      archiveSha256: z.literal(meta.sha256),
      exeSha256: hash,
      trophies: z.strictObject({
        format: z.literal('ACHIEVEMENT_%03d'),
        story: z.array(index),
        completion: z.literal(0),
        gallery: z.literal(story.length + 1),
        music: z.literal(story.length + 2),
      }),
    })
    .parse(inputs.native)
  if (!isDeepStrictEqual(story, trophies.story)) throw Error('Native trophy markers mismatch')
  if (new Set(axes.map((a) => a.id)).size !== axes.length) throw Error('Duplicate history axis')
  for (const { id, bit, register, exit, roots: present } of axes) {
    if (
      nodes[exit]?.kind !== 'exit' ||
      !isDeepStrictEqual(
        present,
        roots.flatMap((r, i) => (Math.floor(r.history / 2 ** bit) % 2 ? [i] : [])),
      ) ||
      axes.some((a) => a.id !== id && (a.register === register || a.bit === bit || a.exit === exit))
    )
      throw Error('Clear history mismatch')
  }
  for (const [i, root] of roots.entries()) {
    const entry = entries.find((e) => e.scene === root.scene && (e.carry || root.history === (e.history ?? 0)))
    if (
      !entry ||
      Object.keys(entry.registers ?? {}).length !== axes.length ||
      axes.some((axis) => entry.registers?.[axis.register] !== Number(axis.roots.includes(i)))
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
  for (const { site, markerOnAllPaths: marker, clear, exitId } of facts.terminals) {
    const n = nodes[site]
    if (n?.kind !== 'exit' || n.exitId !== exitId || (n.marker ?? null) !== marker) throw Error('Exit mismatch ' + site)
    if (axes.length && (axes.find((a) => a.exit === site)?.register ?? null) !== clear)
      throw Error('Clear write mismatch ' + site)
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
  for (const [i, { site, children }] of rows.entries()) {
    if (children.length ? menus[site]?.options.length !== children.length : nodes[site]?.kind !== 'exit')
      throw Error('Row mismatch ' + site)
    if (scores.length && children.some((j, p) => scores[j] !== scores[i] + nodes[site].options![p].score!))
      throw Error('Score mismatch ' + site)
  }
  for (const rule of facts.skipCauses) {
    const { target, when, bypasses } = rule
    if (!['gate', 'menu'].includes(nodes[target]?.kind) || !('not' in when))
      throw Error('Invalid skip target ' + target)
    const needs = when.not.child
    if (!('root' in rule)) {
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
      !roots[rule.root] ||
      !menus[target] ||
      !('all' in needs) ||
      [...needs.all.children, ...bypasses].some(
        (p) => !('picked' in p) || !menus[p.picked.site]?.options[p.picked.index],
      )
    )
      throw Error('Invalid scoped skip ' + target)
  }
  const testSites = new Set(tests.map(([s, o]) => s + '+' + o))
  for (const e of facts.events) {
    if (
      !testSites.has(e.trigger.site) ||
      !e.frontier.every((s) => menus[s] || nodes[s]?.kind === 'exit') ||
      (e.visit && !menus[e.visit]) ||
      [...e.prior, e.pick, ...(e.exclude ? [e.exclude] : [])].some(([m, j]) => !menus[m]?.options[j])
    )
      throw Error('Invalid physical event ' + e.id)
  }
  const data = bindings(
    inputs,
    facts,
    menus,
    digest([inputs.build, inputs.graph, inputs.menus, inputs.vm]),
    digest(inputs.facts),
  )
  return { config: { ...config, ...data }, facts, nodes, menus, handoff, trophies }
}
export type Source = ReturnType<typeof load>
