import path from 'node:path'
export { guideSite } from './pages.ts'
import { execSync } from 'node:child_process'
import type { PluginOption } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import mdx from '@mdx-js/rollup'
import remarkGfm from 'remark-gfm'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
type MarkdownExtension = { transforms?: { name: string }[] }
type RemarkData = {
  micromarkExtensions?: { text?: Record<string, { name?: string }[]> }[]
  fromMarkdownExtensions?: (MarkdownExtension | MarkdownExtension[])[]
}

// GFM recognizes bare contacts both during tokenization and in a later tree transform.
function disableGfmAutolinks(this: { data(): unknown }) {
  const { micromarkExtensions, fromMarkdownExtensions } = this.data() as RemarkData
  const names = new Set(['wwwAutolink', 'protocolAutolink', 'emailAutolink'])
  for (const { text } of micromarkExtensions ?? []) {
    if (!text) continue
    for (const [code, constructs] of Object.entries(text)) {
      if (Array.isArray(constructs)) {
        text[code] = constructs.filter(({ name }) => !name || !names.has(name))
      }
    }
  }
  for (const extension of fromMarkdownExtensions?.flat() ?? []) {
    if (extension.transforms) {
      extension.transforms = extension.transforms.filter((fn) => fn.name !== 'transformGfmAutolinkLiterals')
    }
  }
}

export { guideParaglide } from '../vite-paraglide-plugin.ts'
export { guideOffline } from '../vite-offline-plugin.ts'
export { socialCards } from '../vite-social-plugin.ts'
export { ibmPlexFontDisplaySwap } from '../vite-font-plugin.ts'

export function guideMdx(): PluginOption {
  return { ...mdx({ remarkPlugins: [remarkGfm, disableGfmAutolinks] }), enforce: 'pre' }
}
export function guideStart(root = process.cwd()): PluginOption[] {
  const sha =
    process.env.WORKERS_CI_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim()
  const version = sha + '-' + (process.env.BUILD_TIME ?? new Date().toISOString())
  return [
    { name: 'guide-version', config: () => ({ define: { __GUIDE_VERSION__: JSON.stringify(version) } }) },
    tailwindcss(),
    cloudflare({ viteEnvironment: { name: 'ssr' } }),
    // Start always runs the router splitter. Keep loaders independent of the UI.
    tanstackStart({
      client: {
        entry: path
          .relative(path.resolve(root, 'src'), path.join(import.meta.dirname, 'client.tsx'))
          .replaceAll(path.sep, '/'),
      },
      router: {
        codeSplittingOptions: {
          defaultBehavior: [['loader'], ['component', 'errorComponent'], ['pendingComponent', 'notFoundComponent']],
        },
      },
    }),
    react(),
  ]
}
