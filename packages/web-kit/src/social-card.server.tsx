import { Buffer } from 'node:buffer'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import type { SocialCard } from './card.ts'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import satori, { init } from 'satori/standalone'
export type CardTheme = 'sky' | 'winter'
const themes = {
  sky: {
    gradient: 'linear-gradient(158deg, #b4e5ff 0%, #eafaff 55%, #ffefca 100%)',
    ink: '#102f42',
    accent: '#006995',
    stripe: '#65c7de',
  },
  winter: {
    gradient: 'linear-gradient(158deg, #c2d5f7 0%, #eef4ff 55%, #fbe4ef 100%)',
    ink: '#222944',
    accent: '#3e538f',
    stripe: '#98a8e9',
  },
}

function Motif({ theme }: { theme: CardTheme }) {
  const { accent, stripe } = themes[theme]
  return (
    <svg width="300" height="300" viewBox="0 0 300 300">
      <circle cx="150" cy="150" r="136" fill="white" opacity=".55" />
      {theme === 'sky' ? (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            fill="white"
            stroke={stripe}
            strokeWidth="6"
            d="M65 223 Q42 166 99 118 L97 153 Q115 77 252 40 Q250 118 207 155 L226 151 Q188 200 138 201 L154 209 Q113 228 65 223Z"
          />
          <path fill="none" stroke={accent} strokeWidth="6" d="M40 260 Q80 198 220 76" />
        </g>
      ) : (
        <g fill="none" stroke={accent} strokeWidth="7" strokeLinecap="round">
          {[0, 60, 120, 180, 240, 300].map((angle) => (
            <path
              key={angle}
              transform={'rotate(' + angle + ' 150 150)'}
              d="M150 150V43 M118 66L150 94L182 66 M131 122L150 109L169 122"
            />
          ))}
          <circle cx="150" cy="150" r="20" fill="white" stroke={stripe} />
        </g>
      )}
    </svg>
  )
}

let ready: Promise<unknown> | undefined

export interface SocialRuntime {
  layout: WebAssembly.Module
  raster: WebAssembly.Module
  brand: string
  assets: { fetch(request: Request): Promise<Response> }
}

// Resvg emits a single IDAT between IHDR and IEND. Recompress only oversized
// cards, preserving the filtered scanlines and all original pixel values.
function compactPng(bytes: Uint8Array) {
  const png = Buffer.from(bytes)
  if (png.length < 60 * 1024) return png
  const start = png.indexOf('IDAT')
  const end = start + 4 + png.readUInt32BE(start - 4)
  if (png.toString('ascii', end + 8, end + 12) !== 'IEND') throw new Error('Unexpected resvg PNG layout')
  const data = deflateSync(inflateSync(png.subarray(start + 4, end)))
  const result = Buffer.concat([png.subarray(0, start + 4), data, png.subarray(end)])
  result.writeUInt32BE(data.length, start - 4)
  const checksum = start + 4 + data.length
  result.writeUInt32BE(crc32(result.subarray(start, checksum)), checksum)
  return result
}

export function createRenderer(theme: CardTheme, { layout, raster, brand, assets }: SocialRuntime) {
  const { gradient, ink, accent, stripe } = themes[theme]
  const fonts = new Map<string, ArrayBuffer>()
  async function font(path: string, url: URL) {
    const cached = fonts.get(path)
    if (cached) return cached
    const response = await assets.fetch(new Request(new URL(path, url)))
    if (!response.ok) throw new Error('Missing social font ' + path)
    const data = await response.arrayBuffer()
    fonts.set(path, data)
    return data
  }
  return async function render(card: SocialCard, url: URL) {
    const { category, title, subtitle, site, body, caption } = card
    ready ??= Promise.all([init(layout), initWasm(raster)])
    const [light, semibold, regular] = await Promise.all([
      font(brand, url),
      font(body, url),
      caption && font(caption, url),
      ready,
    ])
    const ems = Array.from(title).reduce((width, char) => width + (/[ -~]/.test(char) ? 0.54 : 1), 0)
    const size = Math.min(104, Math.floor(740 / ems))
    const svg = await satori(
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundImage: gradient,
          color: ink,
          fontFamily: 'Plex',
          fontWeight: 600,
        }}
      >
        <div
          style={{
            height: 9,
            backgroundColor: stripe,
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            margin: '64px 76px',
            fontWeight: 300,
            fontSize: 38,
            letterSpacing: 9,
          }}
        >
          <span style={{ marginLeft: 18 }}>{site}</span>
        </div>
        {category && (
          <div
            style={{ display: 'flex', alignItems: 'center', margin: '12px 100px 20px', color: accent, fontSize: 36 }}
          >
            {category}
          </div>
        )}
        <div style={{ marginLeft: 100, marginTop: category ? 0 : 58, fontSize: size, lineHeight: 1.15 }}>{title}</div>
        {subtitle && (
          <div
            style={{
              marginLeft: 100,
              marginTop: 24,
              maxWidth: 680,
              fontWeight: 400,
              fontSize: 28,
              lineHeight: 1.5,
              color: '#4e657a',
            }}
          >
            {subtitle}
          </div>
        )}
        <div style={{ display: 'flex', position: 'absolute', right: 34, bottom: 44 }}>
          <Motif theme={theme} />
        </div>
      </div>,
      {
        width: 1200,
        height: 630,
        fonts: [
          { name: 'Plex', weight: 300, data: light },
          ...(regular ? [{ name: 'Plex', weight: 400 as const, data: regular }] : []),
          { name: 'Plex', weight: 600, data: semibold },
        ],
      },
    )
    const renderer = new Resvg(svg)
    try {
      const image = renderer.render()
      try {
        return compactPng(image.asPng())
      } finally {
        image.free()
      }
    } finally {
      renderer.free()
    }
  }
}
