import { writeFileSync } from 'node:fs'
import { exportPlanner } from '../packages/compiler/src/index.ts'
import { loadAir } from '../games/air/src/index.ts'
import { loadKanon } from '../games/kanon/src/index.ts'

const air = exportPlanner(loadAir().planner)
const kanon = exportPlanner(loadKanon().planner)
writeFileSync(process.argv[2], `{"AIR":${air},"Kanon":${kanon}}\n`)
