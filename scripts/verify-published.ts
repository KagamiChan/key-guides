import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { digest, parseJson } from '../packages/compiler/src/certificate.ts'
import { planRun } from '../packages/guide-ui/src/progress.ts'
import { eventMonitor, plannerArtifact, publicationManifest, recovery, replay, type PickStep } from '@key-guides/core'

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
const join = 'seen090+267412'
const midway = planRun(kanon, { kind: 'inferred', root: 0, join, prior: [], picks: [] }, 'seen412+300626')
const rows = midway.scope!.rows.toSorted((a, b) => a - b)
const traces = {
  repair: [kept, save.suffix],
  hit: trace(repaired, true),
  miss: trace([...repaired.slice(0, -1), goal.exclude!], false),
  rows,
  feasibility: midway.feasibility,
  statuses: kanon.graph.rows[rows[0]].children.map((_, i) => midway.status.get(join + ':' + i)),
}
execFileSync('lake', ['exe', 'key-guides-published', ...dirs, JSON.stringify(traces)], {
  cwd: 'formal',
  stdio: 'inherit',
})
console.log(
  'Verified',
  air.events.length + kanon.events.length,
  'events and both gallery summaries. Lean rejected event, gallery, partition, label and calendar mutations.',
)
