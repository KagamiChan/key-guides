import { createHash } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function digest(data: unknown) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex')
}

// JSON.parse keeps only the last member. Scan string tokens before decoding,
// including escaped spellings of the same key, with one set per object.
export function parseJson(text: string): unknown {
  const stack: Set<string>[] = []
  for (const [token, member] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/g)) {
    if (token === '{') stack.push(new Set())
    else if (token === '}') stack.pop()
    else if (member) {
      const key = JSON.parse(token.slice(0, -member.length)) as string
      const keys = stack.at(-1)!
      if (keys.has(key)) throw Error('Duplicate JSON key ' + key)
      keys.add(key)
    }
  }
  return JSON.parse(text)
}

export function verifierInputs(root: string) {
  const paths = globSync(
    [
      'data/source/*/{build,graph,menus,messages,vm}.json',
      'data/semantics/*/guide.json',
      'data/evidence/AIR/secondary_flags.json',
      'data/evidence/*/{achievements,admission,assignments,callbacks,collections,debug_access,eligibility,events,exits,gallery,native,opaque,persistence,reset,retry,task_outcomes,tasks,variants}.json',
      'formal/**/*.lean',
      'formal/candidates.py',
      'formal/lean-toolchain',
      'formal/lakefile.toml',
      'formal/lake-manifest.json',
      'tools/*.py',
    ],
    { cwd: root, exclude: ['formal/.lake/**'] },
  )
    .map((p) => p.replaceAll('\\', '/'))
    .sort()
  const files = new Map(paths.map((path) => [path, readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n')]))
  return { hash: digest([...files]), files }
}

export function currentCertificate(value: unknown, hash: string) {
  if (!value || typeof value !== 'object') return false
  const { schema, inputs, output, AIR, Kanon, ...extra } = value as Record<string, unknown>
  return (
    schema === 1 && inputs === hash && !!AIR && !!Kanon && !Object.keys(extra).length && output === digest([AIR, Kanon])
  )
}
