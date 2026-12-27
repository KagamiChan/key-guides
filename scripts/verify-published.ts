import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { digest, parseJson } from '../packages/compiler/src/certificate.ts'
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
execFileSync('lake', ['exe', 'key-guides-published', ...dirs, JSON.stringify([kept, save.suffix])], {
  cwd: 'formal',
  stdio: 'inherit',
})
console.log('Lean rejected the misplaced DREAM partition, swapped menu label and changed Kanon calendar day.')
