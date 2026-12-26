import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from './compile.ts'
import type { GamePolicy } from './source.ts'

export { compile }
export type { GamePolicy }
export { layout, restoreJoins } from './layout.ts'

export function emitPublication(outDir: string, policy: GamePolicy, root = process.cwd()) {
  const { manifest, sections, planner, search } = compile(policy, root)
  const directory = join(outDir, manifest.game, manifest.hash)
  mkdirSync(join(directory, 'sections'), { recursive: true })
  function write(name: string, data: unknown) {
    const path = join(directory, name + '.json')
    const content = JSON.stringify(data) + '\n'
    if (existsSync(path)) {
      if (readFileSync(path, 'utf8') !== content) throw Error('Immutable artifact conflict: ' + path)
    } else writeFileSync(path, content, { flag: 'wx' })
  }
  for (const section of sections) write('sections/' + section.id, section)
  write('planner', planner)
  write('search', search)
  write('manifest', manifest)
  return directory
}
