import { globSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { expect, test } from 'vitest'

const root = resolve(import.meta.dirname, '..')

test.each(['packages/ui', 'apps/air', 'apps/kanon'])('%s respects workspace boundaries', (owner) => {
  const forbidden = []
  const files = globSync(owner + '/**/*.{ts,tsx,js,jsx,mjs,css}', {
    cwd: root,
    exclude: ['**/node_modules/**', '**/dist/**', '**/out/**', '**/test-results/**'],
  })
  expect(files.length).toBeGreaterThan(0)
  for (const file of files) {
    const source = readFileSync(resolve(root, file), 'utf8')
    for (const [, specifier = ''] of source.matchAll(/\b(?:from|import|require)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const target = specifier.startsWith('.')
        ? relative(root, resolve(root, dirname(file), specifier))
            .split(sep)
            .join('/')
        : specifier
            .replace(/^@key-guides\/(air|kanon)-app\b/, 'apps/$1')
            .replace(/^@key-guides\/(air|kanon)\b/, 'games/$1')
      const [area, name] = target.split('/')
      if (
        (area === 'apps' && owner !== 'apps/' + name) ||
        (area === 'games' && owner !== 'apps/' + name) ||
        (owner !== 'packages/ui' && /^(?:packages\/ui|@key-guides\/ui)\/src\//.test(target))
      )
        forbidden.push({ file, specifier })
    }
  }
  expect(forbidden).toEqual([])
})
