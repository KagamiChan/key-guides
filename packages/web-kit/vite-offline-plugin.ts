import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { build, type Plugin } from 'vite'

async function bundleWorker() {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: { entry: path.resolve('src/sw.ts'), formats: ['iife'], name: 'GuideWorker' },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!('output' in bundle)) throw new Error('Unexpected worker watch build')
  const { output } = bundle
  if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('Expected a self-contained worker')
  return output[0].code
}

export function precacheManifest(publicRoot: string) {
  let total = 0
  const manifest = ['/offline.html', '/favicon.svg', '/favicon.ico'].map((url) => {
    const content = readFileSync(path.join(publicRoot, url))
    total += content.length
    return { url, revision: createHash('sha256').update(content).digest('hex') }
  })
  if (total >= 200_000) throw Error('Offline shell exceeds 200 KB')
  return manifest
}

let ready: Promise<void> | undefined
export function guideOffline(name = 'Key Guides'): Plugin {
  return {
    name: 'guide-offline',
    apply: 'build',
    applyToEnvironment: (environment) => environment.name === 'client',
    async generateBundle() {
      const publicRoot = this.environment.config.publicDir
      const manifest = precacheManifest(publicRoot)
      ready ??= initWasm(readFileSync(new URL('./node_modules/@resvg/resvg-wasm/index_bg.wasm', import.meta.url)))
      await ready
      const svg = readFileSync(path.join(publicRoot, 'favicon.svg')).toString('base64')
      const icons = [{ size: 180 }, { size: 192 }, { size: 512 }, { size: 512, maskable: true }].map(
        ({ size, maskable }) => {
          const margin = maskable ? 22 : 0
          const frame =
            '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="white"/><image href="data:image/svg+xml;base64,' +
            svg +
            '" x="' +
            margin +
            '" y="' +
            margin +
            '" width="' +
            (100 - margin * 2) +
            '" height="' +
            (100 - margin * 2) +
            '"/></svg>'
          const renderer = new Resvg(frame, { fitTo: { mode: 'width', value: size } })
          const image = renderer.render()
          const fileName =
            size === 180 ? 'apple-touch-icon.png' : (maskable ? 'icon-maskable-' : 'icon-') + size + '.png'
          this.emitFile({ type: 'asset', fileName, source: image.asPng() })
          image.free()
          renderer.free()
          return {
            src: '/' + fileName,
            type: 'image/png',
            sizes: size + 'x' + size,
            purpose: maskable ? 'maskable' : 'any',
          }
        },
      )
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: JSON.stringify({ name, icons, start_url: '/', display: 'standalone' }),
      })
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: 'self.__SW_MANIFEST = ' + JSON.stringify(manifest) + ';\n' + (await bundleWorker()),
      })
    },
  }
}
