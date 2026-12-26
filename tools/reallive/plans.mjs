// Exercise the website solver on the same compiled decision rows as the Lean checker.
import { readFileSync } from 'node:fs'
import { plan } from '../../packages/planner/src/solve.ts'
import { replay } from '../../packages/planner/src/replay.ts'

const { graph, requests } = JSON.parse(readFileSync(0, 'utf8'))
const results = requests.map(([root, goal, before]) =>
  plan(graph, replay(graph, root, []), goal, before)[0].result)
process.stdout.write(JSON.stringify(results))
