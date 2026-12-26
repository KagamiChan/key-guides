// Observed metadata only. The save build, timezone and progress bindings are unknown.
function requireField(ok: boolean, field: string) {
  if (!ok) throw new Error(`Invalid Kanon save: ${field}`)
}

export function parseKanonInfo(bytes: Uint8Array) {
  requireField(bytes.length === 3628, 'info size')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u16 = (at: number) => view.getUint16(at, true)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  function field(at: number, size: number) {
    const data = bytes.subarray(at, at + size)
    const end = data.indexOf(0)
    requireField(end >= 0, 'unterminated text')
    return decoder.decode(data.subarray(0, end))
  }
  requireField(view.getUint32(8, true) === 3600 && u16(12) === 3 && u16(14) === 128, 'profile')
  requireField(field(16, 128) === 'Kanon', 'game')
  function title(at: number) {
    requireField(u16(at) === 128 && u16(at + 130) === 1024, 'block sizes')
    field(at + 132, 1024) // Validate but never retain the narrative preview.
    return field(at + 2, 128)
  }
  const titles = { ja: title(144), en: title(1300), zh: title(2456) }
  const year = u16(3612),
    month = u16(3614),
    day = u16(3616)
  const hour = u16(3618),
    minute = u16(3620),
    second = u16(3622)
  const millisecond = view.getUint32(3624, true)
  requireField(
    year >= 1970 &&
      year <= 9999 &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= new Date(Date.UTC(year, month, 0)).getUTCDate() &&
      hour < 24 &&
      minute < 60 &&
      second < 60 &&
      millisecond < 1000,
    'timestamp',
  )
  return {
    format: 'Kanon.info' as const,
    titles,
    timestamp: { year, month, day, hour, minute, second, millisecond },
  }
}

export function parseKanonDat(bytes: Uint8Array) {
  // One literal, then at most one definition for each u16 code from 257.
  const maxCodes = 1 + 65536 - 257
  requireField(bytes.length >= 39 && bytes.length <= 37 + 2 * maxCodes, 'dat size')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u32 = (at: number) => view.getUint32(at, true)
  const tag = (at: number, value: string) => [...value].every((c, i) => bytes[at + i] === c.charCodeAt(0))
  requireField(tag(0, 'SAVEDATA\0') && tag(17, 'LZW\0'), 'slot signature')
  const size = u32(21),
    count = u32(29)
  requireField(size === 360007 && u32(25) === 1 && u32(33) === size && bytes.length === 37 + 2 * count, 'single block')
  // Metadata inspection needs only phrase lengths. This checks every reference
  // and expansion bound without materializing the private payload.
  const lengths = new Uint32Array(count + 256)
  lengths.fill(1, 0, 256)
  let expanded = 0,
    previous = 0
  for (let i = 0; i < count; i++) {
    const code = view.getUint16(37 + 2 * i, true)
    const next = 256 + i
    requireField(code !== 256 && code <= next, 'LZW code')
    if (i > 0) lengths[next] = previous + 1
    previous = lengths[code]!
    expanded += previous
    requireField(expanded <= size, 'expansion limit')
  }
  requireField(expanded === size, 'expansion length')
  return { format: 'Kanon.dat/LZW' as const, count, expanded }
}
