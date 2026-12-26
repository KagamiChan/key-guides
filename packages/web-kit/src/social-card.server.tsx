import { Buffer } from 'node:buffer'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import satori, { init } from 'satori/standalone'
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

export type Motif = 'sky' | 'winter'
export type SocialCard = { brand: string; title: string; font: string; motif: Motif }
let ready: Promise<unknown> | undefined
export function createSocialCardHandler(
  cards: ReadonlyMap<string, SocialCard>,
  wasm: { layout: WebAssembly.Module; raster: WebAssembly.Module },
  font: (url: URL) => Promise<ArrayBuffer>,
) {
  return async (request: Request) => {
    const url = new URL(request.url)
    const card = cards.get(url.pathname)
    if (!card) return new Response(null, { status: 404 })
    if (request.url.split('#')[0].includes('?'))
      return new Response(null, { status: 308, headers: { Location: url.pathname } })
    ready ??= Promise.all([init(wasm.layout), initWasm(wasm.raster)])
    const [data] = await Promise.all([font(new URL(card.font, url)), ready])
    const bytes = await renderSocialCard(card, data)
    return new Response(bytes, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=604800' },
    })
  }
}

async function renderSocialCard({ title, brand, motif }: SocialCard, data: ArrayBuffer) {
  const winter = motif === 'winter'
  const accent = winter ? '#66619a' : '#087590'
  const ems = Array.from(title).reduce((width, char) => width + (/[ -~]/.test(char) ? 0.6 : 1), 0)
  const svg = await satori(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        flexDirection: 'column',
        backgroundImage: winter
          ? 'linear-gradient(155deg, #d6e3fd, #f9fbff 64%, #e6def5)'
          : 'linear-gradient(155deg, #91d7f8, #eaf9ff 64%, #ffefc6)',
        color: '#122b49',
        fontFamily: 'Plex',
        fontWeight: 600,
        padding: 84,
      }}
    >
      <div style={{ fontSize: 42, color: accent, letterSpacing: 8 }}>{brand}</div>
      <div style={{ marginTop: 132, fontSize: Math.min(110, Math.floor(980 / ems)) }}>{title}</div>
      <svg width="320" height="320" viewBox="0 0 320 320" style={{ position: 'absolute', right: 18, bottom: -44 }}>
        {winter ? (
          [0, 60, 120].map((angle) => (
            <path
              key={angle}
              transform={'rotate(' + angle + ' 160 160)'}
              stroke={accent}
              fill="none"
              strokeWidth="5"
              d="M160 30V290 M124 64L160 96L196 64 M124 256L160 224L196 256"
            />
          ))
        ) : (
          <path d="M12 214Q125 200 272 54Q251 164 12 214 M46 228Q161 218 278 133Q222 214 46 228" fill={accent} />
        )}
      </svg>
    </div>,
    { width: 1200, height: 630, fonts: [{ name: 'Plex', weight: 600, data }] },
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
