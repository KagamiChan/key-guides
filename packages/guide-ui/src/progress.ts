import { useEffect, useState } from 'react'
import { atom, useAtom } from 'jotai'
import {
  pick,
  index,
  replay,
  forward,
  eventMonitor,
  suffixPlan,
  recovery,
  endingStep,
  type EventGoal,
  type PublicationManifest,
  type PlannerArtifact,
  type PickStep,
} from '@key-guides/core'
import { z } from 'zod'
import type { Status } from './model.ts'
const historySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({
    kind: z.literal('confirmed'),
    root: index,
    picks: z.array(pick),
    linked: z.strictObject({ root: index, picks: z.array(pick) }).optional(),
  }),
  z.strictObject({
    kind: z.literal('inferred'),
    root: index,
    join: z.string().optional(),
    observed: z.string().optional(),
    prior: z.array(pick).default([]),
    picks: z.array(pick),
  }),
])
export type History = z.infer<typeof historySchema>
type State = {
  history: History
  goal: string
  checklist: ReadonlySet<string>
  pin: string
  imports: History[]
  conflict?: History
  error: boolean
  ready: boolean
}
const initial: State = {
  history: { kind: 'unknown' },
  goal: '',
  checklist: new Set(),
  pin: '',
  imports: [],
  error: false,
  ready: false,
}
function parse(value: string | null): History {
  return value === null ? { kind: 'unknown' } : historySchema.parse(JSON.parse(value))
}
function same(a: History, b: History) {
  return JSON.stringify(a) === JSON.stringify(b)
}
// Older versions had no timestamp. Never silently choose between conflicting runs.
function migrate(base: string, prefix: string, hash: string) {
  const legacy = new Map<string, Set<string>>()
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(base)) continue
    const suffix = key.slice(base.length)
    const match = /^([a-f0-9]{64}):(history|goal|pin:.+|check:.+)$/.exec(suffix)
    if (!match) continue
    const name = match[2]
    if (!legacy.has(name)) legacy.set(name, new Set())
    legacy.get(name)!.add(localStorage.getItem(key)!)
  }
  for (const [name, values] of legacy) {
    if (localStorage.getItem(prefix + name) !== null) continue
    const exact = localStorage.getItem(base + hash + ':' + name)
    if (exact !== null || values.size === 1) localStorage.setItem(prefix + name, exact ?? [...values][0])
    else if (name === 'history') localStorage.setItem(prefix + 'imports', JSON.stringify([...values]))
  }
  localStorage.setItem(prefix + 'migrated', '1')
}

// Independent keys keep changes to unrelated checklist items and pins commutative.
export function useProgress(manifest: PublicationManifest, section: string) {
  const [store] = useState(() => atom(initial))
  const [state, set] = useAtom(store)
  const base = 'key-guides:' + manifest.game + ':'
  const prefix = base + 'v1:'
  const validPin = (id: string) => (manifest.owners[id] === section ? id : '')
  const validGoal = (id: string) =>
    manifest.exits.includes(id) || (id.startsWith('event:') && manifest.owners[id]) ? id : ''
  const pinKey = 'pin:' + section
  useEffect(() => {
    function read() {
      try {
        if (!localStorage.getItem(prefix + 'migrated')) migrate(base, prefix, manifest.hash)
        const checked = prefix + 'check:'
        const checklist = new Set(
          Object.keys(localStorage)
            .filter((k) => k.startsWith(checked) && localStorage.getItem(k) === '1')
            .map((k) => k.slice(checked.length)),
        )
        const history = parse(localStorage.getItem(prefix + 'history'))
        const imports = z
          .array(z.string())
          .parse(JSON.parse(localStorage.getItem(prefix + 'imports') ?? '[]'))
          .map(parse)
        set((s) => ({
          ...s,
          ready: true,
          imports,
          history,
          checklist,
          goal: validGoal(localStorage.getItem(prefix + 'goal') ?? ''),
          pin: validPin(localStorage.getItem(prefix + pinKey) ?? ''),
        }))
      } catch {
        set((s) => ({ ...s, ready: true, error: true }))
      }
    }
    read()
    function sync(event: StorageEvent) {
      if (event.key === null) {
        read()
        return
      }
      if (!event.key.startsWith(prefix)) return
      const key = event.key.slice(prefix.length)
      try {
        const value = localStorage.getItem(event.key)
        if (key === 'imports') set((s) => ({ ...s, imports: [] }))
        else if (key === 'history') {
          const incoming = parse(value),
            previous = parse(event.oldValue)
          set((s) =>
            same(s.history, incoming)
              ? { ...s, conflict: undefined }
              : same(s.history, previous) && !s.conflict
                ? { ...s, history: incoming }
                : { ...s, conflict: incoming },
          )
        } else if (key === pinKey) set((s) => ({ ...s, pin: validPin(value ?? '') }))
        else if (key === 'goal') set((s) => ({ ...s, goal: validGoal(value ?? '') }))
        else if (key.startsWith('check:'))
          set((s) => ({ ...s, checklist: toggle(s.checklist, key.slice(6), value === '1') }))
      } catch {
        set((s) => ({ ...s, error: true }))
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [manifest, prefix, pinKey, set])
  function write(key: string, value: string) {
    try {
      if (value) localStorage.setItem(prefix + key, value)
      else localStorage.removeItem(prefix + key)
    } catch {
      set((s) => ({ ...s, error: true }))
    }
  }
  function history(next: History, force = false) {
    if (!force && !state.error) {
      try {
        const saved = parse(localStorage.getItem(prefix + 'history'))
        if (!same(saved, state.history)) {
          set((s) => ({ ...s, conflict: saved }))
          return
        }
      } catch {
        set((s) => ({ ...s, error: true }))
      }
    }
    next = historySchema.parse(next)
    write('history', JSON.stringify(next))
    if (state.imports.length) write('imports', '')
    set((s) => ({ ...s, history: next, imports: [], conflict: undefined }))
  }
  return {
    ...state,
    update: history,
    setPin(pin: string) {
      write(pinKey, pin)
      set((s) => ({ ...s, pin }))
    },
    setGoal(goal: string) {
      write('goal', goal)
      set((s) => ({ ...s, goal }))
    },
    check(id: string, checked: boolean) {
      write('check:' + id, checked ? '1' : '')
      set((s) => ({ ...s, checklist: toggle(s.checklist, id, checked) }))
    },
  }
}
function toggle(set: ReadonlySet<string>, id: string, checked: boolean) {
  const next = new Set(set)
  if (checked) next.add(id)
  else next.delete(id)
  return next
}
export type ProgressStore = ReturnType<typeof useProgress>
// Goals share an entry scene, even if a particular clear history excludes one.
export function chapterGoals(p: PlannerArtifact, root: number, linkedRoot?: number) {
  const scene = p.graph.roots[root]?.scene
  const goals = new Set(
    p.graph.roots.filter((r) => r.scene === scene).flatMap((r) => p.guidance.nodes[r.row].reachable.exits),
  )
  const origin = p.graph.roots[linkedRoot ?? root]
  if (origin)
    for (const { id, scope } of p.events) {
      if (
        scope.kind === 'episode'
          ? scope.entry === scene
          : p.guidance.nodes[origin.row].reachable.exits.includes(scope.from)
      )
        goals.add(id)
    }
  return goals
}

export type RunScope = {
  root: number
  rows: number[]
  picks: PickStep[]
  confirmed?: boolean
  linked?: boolean
  goal?: string
  past?: Map<string, number[]>
  gap?: { start: number; positions: { origin: number; row: number }[] }
  recovery?: ReturnType<typeof recovery>
  prefix?: (origin: number) => PickStep[]
}
type Run = {
  status: Map<string, Status>
  traversed: Set<string>
  invalid?: boolean
  repair?: History
  scope?: RunScope
  sites?: string[]
  partial?: boolean
  eventHit?: boolean
  eventPath?: PickStep[]
  unreachable?: boolean
  plan?: PlannerArtifact['guidance']['plans'][number]
  sample?: PickStep[]
  earlier?: string
  current?: { site: string; terminal: boolean; nextRoot?: number }
}
function planEvent(
  p: PlannerArtifact,
  event: EventGoal,
  history: Exclude<History, { kind: 'unknown' }>,
  rows: number[],
  status: Map<string, Status>,
) {
  const monitor = eventMonitor(p.graph, event, p.handoff)
  const linked = history.kind === 'confirmed' ? history.linked : undefined
  let initial = monitor.start(linked?.root ?? history.root)
  if (linked) initial = monitor.transfer(monitor.follow(initial, linked.picks))!
  const candidates =
    history.kind === 'inferred' ? monitor.positions([monitor.follow(initial, history.prior)], history.join!) : [initial]
  // Keep distinct derivatives even when earlier answers converge in the
  // exit graph. Drop incompatible inferred prefixes before giving advice.
  const states = candidates.flatMap((s) => {
    for (const [site, j] of history.picks) {
      if (p.graph.rows[s.row].site !== site) return []
      s = monitor.answer(s, j)
    }
    return rows.includes(s.row) ? [s] : []
  })
  const pending = states.filter((s) => !s.hit && monitor.plan(s))
  const reached = states.filter((s) => s.hit).length
  const eventHit = reached === states.length
  const partial = (reached > 0 && !eventHit) || (pending.length > 0 && pending.length !== states.length)
  const eventPath = history.kind === 'confirmed' && pending.length ? monitor.plan(pending[0]) : undefined
  const menu = p.graph.rows[rows[0]]
  if (pending.length && !reached && rows.every((i) => p.graph.rows[i].site === menu.site)) {
    menu.children.forEach((_, j) => {
      const kept = pending.filter((s) => monitor.plan(monitor.answer(s, j))).length
      status.set(menu.site + ':' + j, !kept ? 'trap' : kept === states.length ? 'viable' : 'risk')
    })
  }
  return { eventHit, eventPath, partial, unreachable: !pending.length && !reached }
}

export function planRun(p: PlannerArtifact, history: History, goal: string): Run {
  const status = new Map<string, Status>()
  const traversed = new Set<string>()
  const empty = { status, traversed }
  if (history.kind === 'unknown') return empty
  const { root, picks } = history
  const { graph, guidance } = p
  if (!graph.roots[root]) return { ...empty, invalid: true }
  if (history.kind === 'confirmed' && history.linked) {
    const { linked } = history
    try {
      if (replay(graph, linked.root, linked.picks, p.handoff).nextRoot !== root) return { ...empty, invalid: true }
    } catch {
      return { ...empty, invalid: true }
    }
  }
  const prior = history.kind === 'inferred' ? history.prior : []
  let start = graph.roots[root].row
  for (const [site, i] of prior) {
    if (graph.rows[start].site !== site || graph.rows[start].children[i] === undefined)
      return { ...empty, invalid: true }
    start = graph.rows[start].children[i]
  }
  // Old inferred histories stored a guessed prefix. Retain only its destination.
  if (history.kind === 'inferred' && !history.join) {
    try {
      const { site } = replay(graph, root, picks)
      return { ...empty, repair: { ...history, join: site, picks: [] as PickStep[] } }
    } catch {
      return { ...empty, invalid: true }
    }
  }
  const tree = history.kind === 'inferred' ? forward(graph, start) : undefined
  const candidates =
    tree && history.kind === 'inferred' ? tree.queue.filter((i) => graph.rows[i].site === history.join) : [start]
  if (!candidates.length) return { ...empty, invalid: true }
  const past = new Map<string, number[]>()
  let positions = candidates.map((row) => ({ origin: row, row }))
  for (const [j, [site, i]] of picks.entries()) {
    if (history.kind === 'confirmed') past.set(site, [...(past.get(site) ?? []), positions[0].row])
    positions = positions
      .filter(({ row }) => graph.rows[row].site === site && graph.rows[row].children[i] !== undefined)
      .map(({ origin, row }) => ({ origin, row: graph.rows[row].children[i] }))
    if (!positions.length)
      return {
        ...empty,
        repair:
          history.kind === 'inferred'
            ? { ...history, observed: undefined, picks: picks.slice(0, j) }
            : { ...history, picks: picks.slice(0, j) },
      }
    const option = site + ':' + i
    traversed.add(site + '>' + option)
    const destinations = new Set(positions.map(({ row }) => graph.rows[row].site))
    if (destinations.size === 1 && !p.paths.some((path) => path.pick.join(':') === option))
      traversed.add(option + '>' + graph.rows[positions[0].row].site)
  }
  if (history.kind === 'inferred' && history.observed) {
    positions = positions.filter(({ row }) => graph.rows[row].site === history.observed)
    if (!positions.length) return { ...empty, invalid: true }
  }
  const rows = [...new Set(positions.map((x) => x.row))]
  const sites = [...new Set(rows.map((i) => graph.rows[i].site))]
  const sample = [...prior, ...(tree?.pathTo(positions[0].origin) ?? []), ...picks]
  const current = replay(graph, root, sample, p.handoff)
  const nextRoot = history.kind === 'confirmed' ? current.nextRoot : undefined
  // Keep a witness from a compatible origin for every future row. A
  // root-wide shortest path could contradict an already confirmed answer.
  const origins = new Map(positions.map(({ row, origin }) => [row, origin]))
  const linked = history.kind === 'confirmed' ? history.linked : undefined
  const active = chapterGoals(p, root, linked?.root).has(goal)
  const scope: RunScope = {
    root,
    rows,
    picks: [...prior, ...picks],
    linked: !!linked,
    confirmed: history.kind === 'confirmed',
    goal: active ? goal : undefined,
    past,
    gap: tree ? { start, positions } : undefined,
    prefix: (row) => [...prior, ...(tree?.pathTo(origins.get(row)!) ?? []), ...picks],
  }
  const event = active && p.events.find((e) => e.id === goal)
  if (event) {
    const result = planEvent(p, event, history, rows, status)
    if (result.unreachable && history.kind === 'confirmed') scope.recovery = recovery(p, goal, history)
    return {
      ...empty,
      scope,
      sites,
      sample,
      earlier: graph.rows[start].site,
      current: sites.length === 1 ? { site: current.site, terminal: current.terminal, nextRoot } : undefined,
      ...result,
    }
  }
  const viable = active ? rows.filter((i) => guidance.nodes[i].reachable.exits.includes(goal)) : []
  const unreachable = active && !viable.length
  if (unreachable && history.kind === 'confirmed') scope.recovery = recovery(p, goal, history)
  const plan = history.kind === 'confirmed' && viable.length ? suffixPlan(p, root, rows[0], goal) : undefined
  if (sites.length === 1 && viable.length) {
    graph.rows[rows[0]].children.forEach((_, i) => {
      const losses = viable.filter((row) => guidance.nodes[row].choices[i].excludes.includes(goal)).length
      const id = current.site + ':' + i
      if (losses) status.set(id, losses === viable.length ? 'trap' : 'risk')
      else if (plan?.witness[0]?.[1] === i) status.set(id, endingStep(p, rows[0], goal, i, plan.required))
      else if (viable.length < rows.length) status.set(id, 'risk')
      else status.set(id, 'viable')
    })
  }
  return {
    ...empty,
    scope,
    sites,
    partial: viable.length > 0 && viable.length < rows.length,
    unreachable,
    plan,
    sample,
    earlier: graph.rows[start].site,
    current: sites.length === 1 ? { site: current.site, terminal: current.terminal, nextRoot } : undefined,
  }
}
