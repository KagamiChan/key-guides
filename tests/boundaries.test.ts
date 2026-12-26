import { readFileSync, globSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { parseSync, Visitor } from 'oxc-parser'
import { test, expect } from 'vitest'

const units = globSync(['packages/*/package.json', 'games/*/package.json']).map((file) => {
  const { name, exports, dependencies, devDependencies } = JSON.parse(readFileSync(file, 'utf8')) as {
    name: string
    exports: Record<string, string>
    devDependencies?: Record<string, string>
    dependencies: Record<string, string>
  }
  return {
    dir: dirname(file),
    name,
    dependencies,
    devDependencies,
    publicPaths: Object.keys(exports).map((path) => name + path.slice(1)),
  }
})
for (const unit of units)
  test(unit.name + ' uses declared public exports only', () => {
    const allowed =
      unit.name === '@key-guides/core'
        ? []
        : unit.name === '@key-guides/guide-ui'
          ? ['@key-guides/core', '@key-guides/web-kit']
          : unit.dir.startsWith('games')
            ? ['@key-guides/core', '@key-guides/compiler']
            : ['@key-guides/core']
    for (const name of Object.keys(unit.dependencies))
      if (name.startsWith('@key-guides/')) expect(allowed).toContain(name)
    for (const file of globSync('**/*.{ts,tsx,mts,js,mjs}', {
      cwd: unit.dir,
      exclude: ['node_modules/**', 'dist/**', 'src/paraglide/**'],
    })) {
      const testFile = /\.test\.tsx?$/.test(file)
      const server =
        unit.name === '@key-guides/web-kit' && (/^(vite-|src[\\/]vite\.ts)/.test(file) || file.endsWith('.server.tsx'))
      const deps = testFile ? { ...unit.dependencies, ...unit.devDependencies } : unit.dependencies
      const paths = units.filter((other) => Object.hasOwn(deps, other.name)).flatMap((other) => other.publicPaths)
      const path = resolve(unit.dir, file)
      const { program, errors } = parseSync(file, readFileSync(path, 'utf8'))
      expect(errors, path).toEqual([])
      function check(source: string) {
        if (source === 'virtual:social-cards' && unit.name === '@key-guides/web-kit' && file.endsWith('social-card.ts'))
          return
        if (source.startsWith('.')) {
          const target = resolve(dirname(path), source)
          expect(
            target.startsWith(resolve(unit.dir) + sep) && !target.split(sep).includes('node_modules'),
            path + ' → ' + source,
          ).toBe(true)
        } else if (source.startsWith('@key-guides/')) expect(paths, path).toContain(source)
        else if (source.startsWith('node:'))
          expect(unit.name === '@key-guides/compiler' || server || testFile, path).toBe(true)
        else if (source !== 'vitest' || !testFile) {
          const dep = source
            .split('/')
            .slice(0, source.startsWith('@') ? 2 : 1)
            .join('/')
          expect(Object.keys(deps), path).toContain(dep)
          if (!server && !testFile && unit.name === '@key-guides/web-kit')
            expect(
              [
                'vite',
                'subset-font',
                '@cloudflare/vite-plugin',
                '@inlang/paraglide-js',
                '@tailwindcss/vite',
                '@mdx-js/rollup',
              ],
              path,
            ).not.toContain(dep)
        }
      }
      new Visitor({
        ImportDeclaration(n) {
          check(n.source.value)
        },
        ExportNamedDeclaration(n) {
          if (n.source) check(n.source.value)
        },
        ExportAllDeclaration(n) {
          check(n.source.value)
        },
        ImportExpression(n) {
          if (n.source.type !== 'Literal' || typeof n.source.value !== 'string') throw Error(path)
          check(n.source.value)
        },
        TSImportType(n) {
          check(n.source.value)
        },
        CallExpression(n) {
          if (n.callee.type === 'Identifier' && n.callee.name === 'require') throw Error(path)
        },
      }).visit(program)
    }
  })
