import { mkdirSync, writeFileSync } from 'node:fs'
import { compile } from '@key-guides/compiler'
import { air } from '@key-guides/air'
import { kanon } from '@key-guides/kanon'

mkdirSync('out/examples', { recursive: true })
for (const game of [air, kanon]) {
  const { manifest, sections, planner } = compile(game, '../..')
  writeFileSync('out/examples/' + game.game + '.json', JSON.stringify({ manifest, sections, planner }))
}
