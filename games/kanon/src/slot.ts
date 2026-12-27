// Observed metadata only. The save build, timezone and progress bindings are unknown.
function requireField(ok: boolean, field: string) {
  if (!ok) throw new Error(`Invalid Kanon save: ${field}`)
}

export function parseKanonInfo(bytes: Uint8Array) {
  // Validate metadata lengths and fields only. Skip the leading 8-byte hash
  // because its coverage has not been independently verified for Kanon info.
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

// XXH64 with seed zero. Reduce to unsigned 64 bits before every right shift.
export function xxh64(bytes: Uint8Array): bigint {
  const p1 = 0x9e3779b185ebca87n
  const p2 = 0xc2b2ae3d27d4eb4fn
  const p3 = 0x165667b19e3779f9n
  const p4 = 0x85ebca77c2b2ae63n
  const p5 = 0x27d4eb2f165667c5n
  const u64 = (x: bigint) => BigInt.asUintN(64, x)
  function rotate(x: bigint, bits: bigint) {
    const word = u64(x)
    return u64(word << bits) | (word >> (64n - bits))
  }
  const round = (acc: bigint, word: bigint) => u64(rotate(acc + word * p2, 31n) * p1)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  let i = 0
  let hash = p5
  if (bytes.length >= 32) {
    const lanes = [p1 + p2, p2, 0n, -p1]
    while (i + 32 <= bytes.length) {
      for (let lane = 0; lane < 4; lane++, i += 8) {
        lanes[lane] = round(lanes[lane]!, view.getBigUint64(i, true))
      }
    }
    hash = rotate(lanes[0]!, 1n) + rotate(lanes[1]!, 7n) + rotate(lanes[2]!, 12n) + rotate(lanes[3]!, 18n)
    for (const lane of lanes) hash = u64((hash ^ round(0n, lane)) * p1 + p4)
  }
  hash = u64(hash + BigInt(bytes.length))
  for (; i + 8 <= bytes.length; i += 8) {
    hash = u64(rotate(hash ^ round(0n, view.getBigUint64(i, true)), 27n) * p1 + p4)
  }
  if (i + 4 <= bytes.length) {
    hash = u64(rotate(hash ^ (BigInt(view.getUint32(i, true)) * p1), 23n) * p2 + p3)
    i += 4
  }
  for (; i < bytes.length; i++) hash = u64(rotate(hash ^ (BigInt(bytes[i]!) * p5), 11n) * p1)
  hash = u64((hash ^ (hash >> 33n)) * p2)
  hash = u64((hash ^ (hash >> 29n)) * p3)
  return hash ^ (hash >> 32n)
}

export function parseKanonDat(bytes: Uint8Array) {
  // One literal, then at most one definition for each u16 code from 257.
  const maxCodes = 1 + 65536 - 257
  requireField(bytes.length >= 39 && bytes.length <= 37 + 2 * maxCodes, 'dat size')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u32 = (at: number) => view.getUint32(at, true)
  const tag = (at: number, value: string) => [...value].every((c, i) => bytes[at + i] === c.charCodeAt(0))
  // Native Kanon 0x2868F7–0x2869F1 hashes the entire packed stream, including its LZW tag.
  const lzwOffset = 17
  requireField(tag(0, 'SAVEDATA\0') && tag(lzwOffset, 'LZW\0'), 'slot signature')
  requireField(view.getBigUint64(9, true) === xxh64(bytes.subarray(lzwOffset)), 'slot checksum')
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
