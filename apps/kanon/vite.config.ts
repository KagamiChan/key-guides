import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
// Bundle this TSX module into the Node config before Vite starts.
import { kanonTheme } from './src/theme.ts'
import { themeBootstrap, themeCSS } from '../../packages/ui/src/theme.tsx'

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: 'kanon-offline',
      apply: 'build',
      writeBundle({ dir = 'dist' }) {
        const worker = readFileSync('sw.js', 'utf8')
        const hash = createHash('sha256').update(worker)
        const files = readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter(file => file.isFile())
          .map(file => relative(dir, join(file.parentPath, file.name)).split(sep).join('/'))
          .filter(path => path !== '_headers' && path !== 'sw.js')
          .sort()
        for (const path of files) hash.update(path).update(readFileSync(join(dir, path)))
        // Workers serves index.html at the canonical root.
        const urls = files.map(path => path === 'index.html' ? '/' : '/' + path)
        writeFileSync(join(dir, 'sw.js'),
          `const version = '${hash.digest('hex').slice(0, 20)}'\nconst urls = ${JSON.stringify(urls)}\n${worker}`)
      },
    },
    {
      name: 'kanon-appearance',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'plex-license.txt',
          source: readFileSync('node_modules/@ibm/plex-sans/fonts/complete/woff2/license.txt'),
        })
      },
      transformIndexHtml(html) {
        const colors = (['light', 'dark'] as const).map(
          (mode) =>
            `<meta name="theme-color" data-kg-mode="${mode}" media="(prefers-color-scheme: ${mode})" content="${kanonTheme[mode]['bg-page']}">`,
        )
        return html.replace(
          '<!-- appearance -->',
          [...colors, `<script>${themeBootstrap(kanonTheme)}</script>`, `<style>${themeCSS(kanonTheme)}</style>`].join(
            '\n',
          ),
        )
      },
    },
  ],
})
