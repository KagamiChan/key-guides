import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { digest, parseJson } from '../packages/compiler/src/certificate.ts'
import { planRun } from '../packages/guide-ui/src/progress.ts'
import {
  eventMonitor,
  plannerArtifact,
  publicationManifest,
  recovery,
  replay,
  forward,
  type EventPosition,
  type PlannerArtifact,
  type PickStep,
} from '@key-guides/core'

const dirs = ['air', 'kanon'].map((app) => {
  const root = resolve('apps', app, 'dist/client/publication')
  const hashes = readdirSync(root)
  if (hashes.length !== 1) throw Error('Expected one Worker publication for ' + app)
  const dir = resolve(root, hashes[0])
  const read = (file: string) => parseJson(readFileSync(resolve(dir, file + '.json'), 'utf8'))
  const manifest = read('manifest')
  const { hash, sections } = publicationManifest.parse(manifest)
  const { hash: _, ...summary } = manifest as Record<string, unknown>
  if (
    hash !== hashes[0] ||
    digest([summary, sections.map((s) => read('sections/' + s.id)), read('planner'), read('search')]) !== hash
  )
    throw Error('Publication digest mismatch for ' + app)
  return dir
})

// Pass the production planner's repair to the VM checker, including the
// retained prefix. The last answer hits before the next input, not an exit.
const air = plannerArtifact.parse(parseJson(readFileSync(resolve(dirs[0], 'planner.json'), 'utf8')))
const kanon = plannerArtifact.parse(parseJson(readFileSync(resolve(dirs[1], 'planner.json'), 'utf8')))
for (const [id, boundary] of [
  ['event:seen140+302966:1', 'seen140+324570'],
  ['event:seen166+129488:0', 'seen166+129518'],
  ['event:seen090+224632:1', 'seen090+238408'],
  ['event:seen198+220860:1', undefined],
] as const) {
  const event = kanon.events.find((e) => e.id === id)
  if (!event) throw Error('Missing published event ' + id)
  const monitor = eventMonitor(kanon.graph, event)
  const start = monitor.start(0)
  const path = monitor.plan(start)
  if (!path?.length) throw Error('Missing event plan ' + id)
  const end = monitor.follow(start, path)
  const site = kanon.graph.rows[end.row].site
  if (!end.hit || monitor.follow(start, path.slice(0, -1)).hit || (boundary && site !== boundary))
    throw Error('Incorrect first event boundary ' + id)
}
const goal = air.events.find((e) => e.id === 'event:seen163+280266:1')!
const monitor = eventMonitor(air.graph, goal, air.handoff)
const linked = { root: 0, picks: monitor.plan(monitor.start(0))!.slice(0, 55) }
const dream = replay(air.graph, linked.root, linked.picks, air.handoff)
if (dream.row !== 125 || dream.nextRoot !== 3) throw Error('Unexpected DREAM handoff')
const picks: PickStep[] = []
for (const j of [0, 0, 1, 1]) picks.push([replay(air.graph, dream.nextRoot, picks).site, j])
const save = recovery(air, goal.id, { root: dream.nextRoot, picks, linked })?.save
if (!save?.beforeLink || save.step !== 13 || save.menu !== linked.picks[13][0] || save.suffix.length !== 46)
  throw Error('Missing DREAM reload')
const kept = linked.picks.slice(0, save.step)
const repaired = [...kept, ...save.suffix]
const handoff = replay(air.graph, 0, repaired.slice(0, 55), air.handoff)
if (handoff.row !== dream.row || replay(air.graph, dream.nextRoot, repaired.slice(55)).row !== 119)
  throw Error('Wrong event repair boundary')
function trace(path: PickStep[], hit: boolean) {
  let state = monitor.start(0)
  const encode = () => [state.row, state.progress, state.visited, state.linked, state.hit]
  const states = [encode()]
  for (const [site, j] of path) {
    state = monitor.follow(state, [[site, j]])
    states.push(encode())
    const linked = monitor.transfer(state)
    if (linked) {
      state = linked
      states.push(encode())
    }
  }
  if (state.hit !== hit || (!hit && monitor.plan(state))) throw Error('Incorrect event verdict')
  return states
}
function exitJoin(p: PlannerArtifact, id: string, join: string) {
  const midway = planRun(p, { kind: 'inferred', root: 0, join, prior: [], picks: [] }, id)
  const rows = midway.scope!.rows.toSorted((a, b) => a - b)
  return {
    id,
    join,
    rows,
    feasibility: midway.feasibility,
    statuses: p.graph.rows[rows[0]].children.map((_, i) => midway.status.get(join + ':' + i)),
  }
}
const traces = {
  repair: [kept, save.suffix],
  hit: trace(repaired, true),
  miss: trace([...repaired.slice(0, -1), goal.exclude!], false),
}

// Preorder, one little-endian word per root or edge, including revisits.
// Lean expands the same graph independently and checks every plan bit.
function code(s: EventPosition) {
  if (s.progress < -1 || s.progress >= 31 || s.row >= 2 ** 23) throw Error('Event state overflow')
  return s.row * 256 + (s.progress + 1) * 8 + Number(s.visited) * 4 + Number(s.linked) * 2 + Number(s.hit)
}

function products(p: PlannerArtifact, game: string, dir: string) {
  const words: number[] = []
  const events = p.events.map((e) => {
    const m = eventMonitor(p.graph, e, p.handoff)
    const seen = new Set<number>()
    function visit(s: EventPosition) {
      const id = code(s)
      words.push(id * 2 + Number(!!m.plan(s)))
      if (seen.has(id)) return
      seen.add(id)
      p.graph.rows[s.row].children.forEach((_, j) => visit(m.answer(s, j)))
      const next = m.transfer(s)
      if (next) visit(next)
    }
    for (const root of m.origins) visit(m.start(root))
    return { id: e.id, origins: m.origins, end: words.length }
  })
  const bytes = Buffer.alloc(words.length * 4)
  words.forEach((n, i) => bytes.writeUInt32LE(n, i * 4))
  writeFileSync(resolve(dir, game + '.bin'), bytes)
  return events
}

function joins(p: PlannerArtifact, ids: readonly string[]) {
  const sites: [string, string, PickStep[]][] = []
  for (const id of ids) {
    const event = p.events.find((e) => e.id === id)!
    for (const site of [p.graph.rows[p.graph.roots[0].row].site, event.pick[0], event.frontier[0], 'invalid'])
      sites.push([id, site, []])
    for (const j of [0, 1]) sites.push([id, event.pick[0], [[event.pick[0], j]]])
    if (!p.handoff) sites.push([id, 'seen080+8574', []])
  }
  if (p.handoff) {
    sites.push(['event:seen203+72536:1', 'seen190+180382', []])
    sites.push(['event:seen163+280266:1', 'seen190+102110', [['seen190+102110', 0]]])
  }
  return sites.map(([goal, join, picks]) => {
    const run = planRun(p, { kind: 'inferred', root: 0, join, prior: [], picks }, goal)
    const rows = (run.scope?.rows ?? []).toSorted((a, b) => a - b)
    const states = (run.eventStates ?? []).map(code).sort((a, b) => a - b)
    const statuses = rows.length
      ? p.graph.rows[rows[0]].children.map((_, i) => run.status.get(p.graph.rows[rows[0]].site + ':' + i))
      : []
    return {
      id: goal,
      join,
      picks,
      rows,
      states,
      statuses,
      feasibility: run.invalid ? 'invalid' : run.feasibility,
      hitScope: run.invalid ? 'invalid' : run.hitScope,
    }
  })
}

function repairCase(p: PlannerArtifact, id: string, path: PickStep[]) {
  const history = { kind: 'confirmed', root: 0, picks: path } as const
  const result = recovery(p, id, history)
  const actual = planRun(p, history, id).scope?.recovery
  if (!result || JSON.stringify(result) !== JSON.stringify(actual)) throw Error('Recovery mismatch ' + id)
  return { id, path, ...result }
}
function endingCase(p: PlannerArtifact, id: string, row: number) {
  const path = forward(p.graph, p.graph.roots[0].row).pathTo(row)!
  const r = p.graph.rows[row]
  const bad = r.children.findIndex((i) => !p.guidance.nodes[i].reachable.exits.includes(id))
  return repairCase(p, id, [...path, [r.site, bad]])
}
const dir = mkdtempSync(resolve(tmpdir(), 'key-guides-'))
try {
  for (const [game, p, ids, endings] of [
    [
      'AIR',
      air,
      ['event:seen190+183140:1', 'event:seen230+144368:1'],
      [endingCase(air, 'seen241+289008', 531), endingCase(air, 'seen501+483426', 15)],
    ],
    [
      'Kanon',
      kanon,
      ['event:seen080+156652:1', 'event:seen166+129488:0'],
      [endingCase(kanon, 'seen288+225194', 2844), endingCase(kanon, 'seen401+340446', 9528)],
    ],
  ] as const) {
    const losses = ids.map((id) => {
      const event = p.events.find((e) => e.id === id)!
      const m = eventMonitor(p.graph, event, p.handoff)
      const path = m.plan(m.start(0))!
      const idx = path.findIndex(([s]) => s === event.pick[0])
      return repairCase(p, id, [...path.slice(0, idx), [event.pick[0], 1 - event.pick[1]]])
    })
    const exitJoins = endings.map(({ id, loss }) => exitJoin(p, id, loss.menu))
    if (game === 'Kanon') exitJoins.push(exitJoin(p, 'seen412+300626', 'seen090+267412'))
    const cases = {
      events: products(p, game, dir),
      joins: joins(p, ids),
      endings,
      losses,
      exitJoins,
    }
    writeFileSync(resolve(dir, game + '.json'), JSON.stringify(cases))
  }
  execFileSync('lake', ['exe', 'key-guides-published', ...dirs, JSON.stringify({ ...traces, dir })], {
    cwd: 'formal',
    stdio: 'inherit',
  })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
