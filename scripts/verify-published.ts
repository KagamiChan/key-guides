import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { digest, parseJson } from '../packages/compiler/src/certificate.ts'
import { publicationManifest } from '@key-guides/core'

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
execFileSync('lake', ['exe', 'key-guides-published', ...dirs], { cwd: 'formal', stdio: 'inherit' })
