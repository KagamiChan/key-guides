import cards from 'virtual:social-cards'
import raster from '@resvg/resvg-wasm/index_bg.wasm'
import layout from 'satori/layout.wasm'
import { createSocialCardHandler } from './social-card.server.tsx'
export function socialCard(assets: { fetch(request: Request): Promise<Response> }) {
  return createSocialCardHandler(cards, { layout, raster }, async (url) => {
    const response = await assets.fetch(new Request(url))
    if (!response.ok) throw Error('Missing social font ' + url)
    return response.arrayBuffer()
  })
}
