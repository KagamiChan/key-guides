// oxlint-disable-next-line typescript/triple-slash-reference -- Ambient Vite modules must follow this source export.
/// <reference path="./social-modules.d.ts" />
import { env } from 'cloudflare:workers'
import raster from '@resvg/resvg-wasm/index_bg.wasm'
import layout from 'satori/layout.wasm'
import cards, { brand } from 'virtual:social-cards'
import { createRenderer, type CardTheme } from './social-card.server.tsx'
import { createSocialCardHandler } from './social-card-cache.ts'
export { createSocialCardHandler }
export type { CardTheme }

export function createGameSocialCardRenderer(theme: CardTheme) {
  return createSocialCardHandler({
    cards,
    render: createRenderer(theme, { layout, raster, brand, assets: env.ASSETS }),
  })
}
