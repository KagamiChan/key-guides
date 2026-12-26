import mdx from '@mdx-js/rollup'
import remarkGfm from 'remark-gfm'
import { cloudflare } from '@cloudflare/vite-plugin'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
export { guideParaglide } from './vite-paraglide-plugin.ts'
export { ibmPlexFontDisplaySwap } from './vite-font-plugin.ts'
export { socialCards, type SocialCardsOptions } from './vite-social-plugin.ts'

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

export function guideMdx() {
  return { ...mdx({ remarkPlugins: [remarkGfm, disableGfmAutolinks] }), enforce: 'pre' as const }
}

export function guideStart() {
  return [
    cloudflare({ viteEnvironment: { name: 'ssr' } }),
    tanstackStart({
      router: {
        codeSplittingOptions: {
          defaultBehavior: [['loader'], ['component', 'errorComponent'], ['pendingComponent', 'notFoundComponent']],
        },
      },
    }),
  ]
}
