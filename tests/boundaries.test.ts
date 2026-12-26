import { globSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { expect, test } from 'vitest'

const root = resolve(import.meta.dirname, '..')

test.each(['packages/ui', 'packages/web-kit', 'apps/air', 'apps/kanon'])(
  '%s respects workspace boundaries',
  (owner) => {
    const forbidden = []
    const manifest = JSON.parse(readFileSync(resolve(root, owner, 'package.json'), 'utf8'))
    const declared = new Set([
      manifest.name,
      ...Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies }),
    ])
    const files = globSync(owner + '/**/*.{ts,tsx,js,jsx,mjs,css}', {
      cwd: root,
      exclude: [
        '**/node_modules/**',
        '**/paraglide/**',
        '**/project.inlang/cache/**',
        '**/dist/**',
        '**/out/**',
        '**/test-results/**',
      ],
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
        const pkg = /^@key-guides\/[^/]+/.exec(specifier)?.[0]
        if (
          (pkg && !declared.has(pkg)) ||
          (area === 'packages' && owner !== 'packages/' + name) ||
          (area === 'apps' && owner !== 'apps/' + name) ||
          (area === 'games' && owner !== 'apps/' + name) ||
          (owner !== 'packages/ui' && /^(?:packages\/ui|@key-guides\/ui)\/src\//.test(target))
        )
          forbidden.push({ file, specifier })
      }
    }
    expect(forbidden).toEqual([])
  },
)
