import { deepStrictEqual, ok } from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { catalogSchema, type Catalog, type Pick } from '@key-guides/model'
import { advance, opportunities, plan, replay, type PlannerGraph, type State } from '@key-guides/planner'
import { checkCatalog } from './check.ts'
import { project } from './project.ts'
import { checkGuidebook } from './guidebook.ts'
export { emitPublication } from './publish.ts'

export interface GamePolicy {
  game: string
  app: number
  build: number
  sha256: string
  achievementSchema: { sha256: string; count: number }
  roots: string[]
  clearBits: Record<number, number>
  scoreRegister?: number
  excludedSkipSites?: string[]
  sections: string[]
  routes: string[]
  chapters: { id: string; sections: string[]; aliases: string[] }[]
}

interface Reduction {
  app: number
  numbers: Record<string, number>
  roots: Record<string, number>
  rows: Omit<State, 'score'>[]
}

function reduce(catalog: Catalog): Reduction {
  const script = fileURLToPath(new URL('./reduce.py', import.meta.url))
  const result = spawnSync('python', ['-B', script], {
    input: JSON.stringify(catalog),
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr)
  return JSON.parse(result.stdout)
}

function decisions(c: Catalog, policy: GamePolicy, model: Reduction): PlannerGraph {
  ok(policy.app === model.app, 'Steam app mismatch')
  deepStrictEqual(new Set(Object.keys(model.roots)), new Set(policy.roots))
  const rows: State[] = []
  const roots: Record<string, number> = {}
  const indexes = new Map<string, number>()
  const pending: number[] = []
  // Keep the original order for an unscored reduction. For scores, intern
  // (VM state, total) in breadth-first order, matching the verifier's rows.
  function intern(vm: number, score: number) {
    const key = `${vm}/${score}`
    const previous = indexes.get(key)
    if (previous !== undefined) return previous
    const index = rows.length
    indexes.set(key, index)
    pending.push(vm)
    rows.push({ ...model.rows[vm]!, score })
    return index
  }
  if (!policy.scoreRegister) model.rows.forEach((_, i) => intern(i, 0))
  for (const [root, vm] of Object.entries(model.roots)) roots[root] = intern(vm, 0)
  for (const [i, vm] of pending.entries()) {
    const row = rows[i]!
    const node = c.graph.nodes[row.site]!
    const gains = 'options' in node ? node.score : undefined
    row.children = model.rows[vm]!.children.map((child, j) => intern(child, row.score + (gains?.[j] ?? 0)))
  }
  const events: PlannerGraph['events'] = {}
  for (const [id, e] of Object.entries(c.events.events)) {
    const steps: [string, number | null][] = [...(e.prior ?? []), [e.menu, e.pick]]
    if (e.visit) steps.push([e.visit, null])
    events[id] = { steps, ...(e.exclude && { exclude: e.exclude }) }
  }
  const prior: PlannerGraph['prior'] = {}
  // Derive carried requirements by chapter reachability, never by labels or
  // by treating the published example run as the only valid history.
  for (const root of new Set(rows.flatMap((row) => (row.carry ? [row.carry] : [])))) {
    const states = new Set([roots[root]!])
    const local = new Set<string>()
    for (const state of states) {
      const row = rows[state]!
      local.add(row.site)
      for (const child of row.children) states.add(child)
    }
    prior[root] = {}
    for (const [id, { steps, exclude }] of Object.entries(events)) {
      if (!local.has(steps.at(-1)![0])) continue
      const requires = steps.filter((step): step is Pick => !local.has(step[0]) && step[1] !== null)
      prior[root][id] = { requires, ...(exclude && !local.has(exclude[0]) && { exclude }) }
    }
  }
  return {
    game: policy.game,
    build: policy.build,
    sha256: policy.sha256,
    roots,
    rows,
    nodes: c.graph.nodes,
    events,
    prior,
    clearBits: policy.clearBits,
    routes: policy.routes,
    ...(policy.scoreRegister && { scoreRegister: policy.scoreRegister }),
  }
}

function verifyPlans(c: Catalog, graph: PlannerGraph) {
  function finish(root: string, picks: Pick[], exit: string, eventId?: string) {
    const event = eventId && graph.events[eventId]
    let state = graph.roots[root]!,
      progress = 0
    for (const [site, index] of picks) {
      let row = graph.rows[state]!
      if (row.carry) row = graph.rows[graph.roots[row.carry]!]!
      ok(site === row.site && row.children[index] !== undefined, `Invalid witness at ${site}/${index}`)
      state = row.children[index]!
      if (event) progress = advance(event, progress, site, index)
    }
    ok(graph.rows[state]!.site === exit && !graph.rows[state]!.children.length, `Wrong exit ${exit}`)
    if (eventId) ok(event && progress === event.steps.length, `Invalid event ${eventId}`)
  }
  for (const example of c.references.examples) {
    finish(
      `${example.entry}/${example.history}`,
      example.answers.map(([s, pc, i]) => [`${s}+${pc}`, i]),
      example.exit.join('+'),
    )
  }
  for (const [root, targets] of Object.entries(c.goals)) {
    const start = replay(graph, root, [])
    for (const exit of Object.keys(c.events.terminals)) {
      const path = targets[exit]
      const { result } = plan(graph, start, exit)[0]!
      ok(Boolean(result) === Boolean(path), `Incorrect reachability for ${root} to ${exit}`)
      if (path && result) {
        deepStrictEqual(result.witness, path.witness)
        deepStrictEqual(result.required, path.required)
      }
    }
  }
  for (const [root, targets] of Object.entries(c['event-goals'])) {
    for (const [id, path] of Object.entries(targets)) {
      const before = path.dreamWitness ?? []
      const origin = before.length
        ? Object.keys(graph.roots).find((name) => graph.rows[graph.roots[name]!]!.site === before[0]![0])
        : root
      ok(origin && graph.events[id], `Missing event origin ${id}`)
      if (before.length) {
        const context = replay(graph, origin, before).contexts[0]
        ok(context && graph.rows[context.state]!.carry === root, 'Wrong carried history')
      }
      deepStrictEqual(path.requires, graph.prior[root]?.[id]?.requires)
      deepStrictEqual(path.exclude, graph.prior[root]?.[id]?.exclude)
      finish(origin, [...before, ...path.witness], path.exit, id)
    }
  }
  deepStrictEqual(opportunities(graph), c.opportunities)
}

function readData(policy: GamePolicy, name: string): unknown {
  const url = new URL(`../../../data/steam/${policy.game}/${name}.json`, import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8'))
}

export function readCatalog(policy: GamePolicy): Catalog {
  return catalogSchema.parse(
    Object.fromEntries(Object.keys(catalogSchema.shape).map((key) => [key, readData(policy, key)])),
  )
}

export function loadPublication(policy: GamePolicy, catalog = readCatalog(policy)) {
  const bundle = compile(policy, catalog)
  const guidebook = checkGuidebook(bundle, {
    achievements: readData(policy, 'achievements'),
    savePoints: readData(policy, 'save-points'),
    skipCauses: readData(policy, 'skip-causes'),
  })
  return { ...bundle, guidebook: { ...guidebook, references: catalog.references } }
}

export type Publication = ReturnType<typeof loadPublication> & { dates?: { date: string; menus: string[] }[] }

export function compile(policy: GamePolicy, input?: unknown) {
  const catalog = input === undefined ? readCatalog(policy) : catalogSchema.parse(input)
  checkCatalog(catalog, policy)
  const model = reduce(catalog)
  const planner = decisions(catalog, policy, model)
  verifyPlans(catalog, planner)
  return {
    policy,
    planner,
    reading: catalog.graph,
    diagram: catalog.diagram,
    details: { notes: catalog.notes, anchors: catalog.anchors, events: catalog.events },
    ...project(catalog, policy, model.numbers),
  }
}

export function exportPlanner(graph: PlannerGraph) {
  return JSON.stringify({ version: 1, ...graph })
}
export type Bundle = ReturnType<typeof compile>
