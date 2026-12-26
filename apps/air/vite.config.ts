import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { guideStart, guideParaglide, guideMdx, ibmPlexFontDisplaySwap, socialCards } from '@key-guides/web-kit/vite'
import { LANG_KEY, LANGS } from '@key-guides/web-kit/i18n'
import type { PublicationManifest } from '@key-guides/web-kit/publication'
import { paths } from './src/paths.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const manifest: PublicationManifest = JSON.parse(read('./out/publication/manifest.json'))
const cards = LANGS.flatMap((lang) => {
  const labels: Record<string, string> = JSON.parse(read('./messages/' + lang + '.json'))
  return paths.map((path) => {
    const slug = path.split('/').at(-1)!
    const section = manifest.sections.find((s) => s.id === slug)
    const title = section?.title[LANG_KEY[lang]] ?? labels['air_' + (slug || 'title')]!
    return { lang, path, title, category: 'Steam', subtitle: slug ? labels.air_title : labels.air_order }
  })
})
export default defineConfig({
  // A new local build can replace hashed assets without changing HEAD.
  define: {
    __BUILD_SHA__: JSON.stringify(
      execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() + '-' + crypto.randomUUID(),
    ),
  },
  plugins: [
    ibmPlexFontDisplaySwap(),
    guideMdx(),
    guideParaglide(import.meta.dirname),
    socialCards({ site: 'AIR', cards }),
    guideStart(),
    react(),
    tailwind(),
    {
      name: 'air-downloads',
      generateBundle() {
        if (this.environment.name !== 'client') return
        this.emitFile({
          type: 'asset',
          fileName: 'AIR-assessment.md',
          source: read('../../data/steam/AIR/acceptance.md'),
        })
        this.emitFile({ type: 'asset', fileName: 'README.md', source: read('../../README.md') })
        this.emitFile({
          type: 'asset',
          fileName: 'plex-license.txt',
          source: read('./node_modules/@ibm/plex-sans/LICENSE.txt'),
        })
      },
    },
  ],
})
