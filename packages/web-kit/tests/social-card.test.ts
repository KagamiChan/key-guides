import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { socialAssets } from '../vite-social-plugin.ts'
import { createSocialCardHandler } from '../src/social-card.server.tsx'
test('real Plex subsets produce rasterized localized social cards', async () => {
  const label = { zh: '选择', en: 'Guide', ja: '攻略' }
  const { assets, cards } = await socialAssets(
    { origin: 'https://guide.test', name: 'AIR', pages: [{ path: '/', label, description: label }] },
    'sky',
  )
  const wasm = (name: string) =>
    new WebAssembly.Module(readFileSync(new URL('../node_modules/' + name, import.meta.url)))
  const handler = createSocialCardHandler(
    cards,
    { raster: wasm('@resvg/resvg-wasm/index_bg.wasm'), layout: wasm('satori/layout.wasm') },
    async (url) => {
      const font = assets.get(url.pathname)!
      expect(font.toString('ascii', 0, 4)).toBe('wOFF')
      return Uint8Array.from(font).buffer
    },
  )
  const get = (path: string) => handler(new Request('https://guide.test' + path))
  const path = '/ja/og/home.png'
  expect((await get(path + '?a')).status).toBe(308)
  expect((await get(path + '?a')).headers.get('Location')).toBe(path)
  expect((await get('/en/og/missing.png')).status).toBe(404)
  const image = await get(path)
  const png = Buffer.from(await image.arrayBuffer())
  expect(image.headers.get('Content-Type')).toBe('image/png')
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  expect(png.toString('ascii', png.length - 8, png.length - 4)).toBe('IEND')
}, 20000)
