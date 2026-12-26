import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { inflateSync, crc32 } from 'node:zlib'
import { build } from 'vite'
import { expect, test, vi } from 'vitest'
import { socialCards } from '../vite-social-plugin.ts'
import { createSocialCardHandler } from '../src/social-card-cache.ts'
import { createRenderer } from '../src/social-card.server.tsx'

const origin = 'https://guide.example'
const require = createRequire(import.meta.url)
function wasm(path: string) {
  return new WebAssembly.Module(new Uint8Array(readFileSync(require.resolve(path))))
}

test('builds hashed WOFF1 subsets and renders both motifs with real Satori and Resvg WASM', async () => {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    publicDir: false,
    plugins: [
      socialCards({
        site: 'GUIDE',
        cards: [
          { lang: 'zh-CN', path: '/', title: '夏日', subtitle: '攻略手册' },
          { lang: 'ja', path: '/guide/day', category: '攻略', title: '冬の朝' },
          { lang: 'en', path: '/guide/intro', title: 'Introduction' },
        ],
      }),
    ],
    build: {
      write: false,
      minify: false,
      lib: { entry: import.meta.dirname + '/cards-entry.ts', formats: ['es'], fileName: 'cards' },
    },
  })
  const bundle = Array.isArray(result) ? result[0]! : result
  if (!('output' in bundle)) throw Error('Unexpected watcher')
  const { output } = bundle
  const fonts = new Map<string, Uint8Array<ArrayBuffer>>()
  let source = ''
  for (const file of output) {
    if (file.type === 'chunk') source = file.code
    else {
      expect(file.fileName).toMatch(/^og-fonts\/[a-f0-9]{16}\.woff$/)
      const bytes = Buffer.from(file.source)
      expect(bytes.toString('ascii', 0, 4)).toBe('wOFF')
      fonts.set('/' + file.fileName, bytes)
    }
  }
  expect(fonts.size).toBe(5)
  const { default: cards, brand }: typeof import('virtual:social-cards') = await import(
    /* @vite-ignore */ 'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
  )
  const assets = {
    async fetch(request: Request) {
      const path = new URL(request.url).pathname
      const bytes = fonts.get(path)
      if (!bytes) throw new Error(path)
      return new Response(bytes)
    },
  }
  const layout = wasm('satori/layout.wasm')
  const raster = wasm('@resvg/resvg-wasm/index_bg.wasm')
  for (const [theme, path] of [
    ['sky', '/zh/og/home.png'],
    ['winter', '/ja/og/guide/day.png'],
    ['sky', '/en/og/guide/intro.png'],
  ] as const) {
    const render = createRenderer(theme, { assets, layout, raster, brand })
    const handler = createSocialCardHandler({ cards, render })
    const response = await handler(new Request(origin + path))
    expect(response.headers.get('content-type')).toBe('image/png')
    const png = Buffer.from(await response.arrayBuffer())
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
    const start = png.indexOf('IDAT')
    const end = start + 4 + png.readUInt32BE(start - 4)
    expect(crc32(png.subarray(start, end))).toBe(png.readUInt32BE(end))
    expect(inflateSync(png.subarray(start + 4, end))).toHaveLength(630 * (1 + 1200 * 4))
  }
}, 30000)

test('redirects before cached hits, rejects unknown paths and coalesces concurrent renders', async () => {
  const render = vi.fn(async () => new Uint8Array([1, 2]))
  const path = '/zh/og/home.png'
  const handler = createSocialCardHandler({
    cards: new Map([
      [path, 1],
      ['/other', 2],
    ]),
    render,
    maxEntries: 1,
  })
  const get = (url: string) => handler(new Request(origin + url))
  await Promise.all([get(path), get(path)])
  expect((await get(path)).headers.get('cache-control')).toContain('public')
  for (const query of ['?', '?v=1']) {
    const response = await get(path + query)
    expect(response.status).toBe(308)
    expect(response.headers.get('location')).toBe(path)
  }
  expect((await get('/missing')).status).toBe(404)
  expect(render).toHaveBeenCalledTimes(1)
  await get('/other')
  await get(path)
  expect(render).toHaveBeenCalledTimes(3)
})
