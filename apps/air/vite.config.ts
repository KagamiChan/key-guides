import { createElement } from 'react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { coastTheme } from './src/theme.ts'
import { ThemeHead } from '@key-guides/ui/theme'

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'catalog', test: /air\.json\?raw/ },
            { name: 'search', test: /search\.json\?raw/ },
            { name: 'guidebook', test: /guidebook\.json\?raw/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwind(),
    {
      name: 'air-offline',
      apply: 'build',
      writeBundle(output) {
        const dir = output.dir!
        const worker = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
        const hash = createHash('sha256').update(worker)
        const files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
          .filter((file) => !['_headers', 'sw.js'].includes(file) && statSync(join(dir, file)).isFile())
          .map((file) => file.replaceAll('\\', '/'))
          .sort()
        for (const file of files) hash.update(file).update(readFileSync(join(dir, file)))
        const assets = files.map((file) => (file === 'index.html' ? '/' : '/' + file))
        writeFileSync(
          join(dir, 'sw.js'),
          `const version = '${hash.digest('hex')}'\nconst assets = ${JSON.stringify(assets)}\n${worker}`,
        )
      },
    },
    {
      name: 'air-appearance',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'plex-license.txt',
          source: readFileSync(new URL('./node_modules/@ibm/plex-sans/LICENSE.txt', import.meta.url)),
        })
      },
      transformIndexHtml(html) {
        return html.replace('<!--appearance-->', renderToStaticMarkup(createElement(ThemeHead, { theme: coastTheme })))
      },
    },
  ],
})
