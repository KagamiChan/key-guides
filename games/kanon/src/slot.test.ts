import { expect, test } from 'vitest'
import { parseKanonDat, parseKanonInfo, xxh64 } from './slot.ts'

test('matches the seed-zero XXH64 vector for ASCII a', () => {
  expect(xxh64(new TextEncoder().encode('a'))).toBe(0xd24ec4f1a98c6e5bn)
})

function info() {
  const bytes = new Uint8Array(3628)
  const view = new DataView(bytes.buffer)
  const encoder = new TextEncoder()
  view.setUint32(8, 3600, true)
  view.setUint16(12, 3, true)
  view.setUint16(14, 128, true)
  bytes.set(encoder.encode('Kanon'), 16)
  for (const [i, title] of ['冬', 'Winter', '冬天'].entries()) {
    const block = 144 + i * 1156
    view.setUint16(block, 128, true)
    bytes.set(encoder.encode(title + '\0residue'), block + 2)
    view.setUint16(block + 130, 1024, true)
    bytes.set(encoder.encode('private'), block + 132)
  }
  for (const [i, field] of [2024, 2, 29, 13, 20, 57, 991].entries()) view.setUint16(3612 + 2 * i, field, true)
  return bytes
}

test('reads only the first terminated titles and wall time from a bounded view', () => {
  const bytes = new Uint8Array(4000)
  bytes.set(info(), 31)
  const original = bytes.slice()
  expect(parseKanonInfo(bytes.subarray(31, 31 + 3628))).toEqual({
    format: 'Kanon.info',
    titles: { ja: '冬', en: 'Winter', zh: '冬天' },
    timestamp: { year: 2024, month: 2, day: 29, hour: 13, minute: 20, second: 57, millisecond: 991 },
  })
  expect(bytes).toEqual(original)
})

test('rejects wrong edition, bad lengths, invalid UTF-8 and impossible dates', () => {
  expect(() => parseKanonInfo(info().subarray(1))).toThrow()
  for (const offset of [8, 12, 14, 16, 144, 1300 + 130, 2456 + 2, 276, 3616, 3618, 3627]) {
    const bytes = info()
    bytes[offset] = 255
    expect(() => parseKanonInfo(bytes)).toThrow()
  }
  expect(() => parseKanonInfo(info().fill(65, 146, 274))).toThrow()
  const badDay = info()
  badDay[3616] = 30
  expect(() => parseKanonInfo(badDay)).toThrow()
})

function slot() {
  // 1 + ... + 848 + 31 bytes. Exercise the special next-free code, then reuse a phrase.
  const codes = [65, ...Array.from({ length: 847 }, (_, i) => i + 257), 286]
  const bytes = new Uint8Array(37 + 2 * codes.length)
  const view = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode('SAVEDATA\0'), 0)
  // Independently computed with Python xxhash.xxh64 over bytes 17 through EOF.
  view.setBigUint64(9, 0x41f788c1bbb4d7edn, true)
  bytes.set(new TextEncoder().encode('LZW\0'), 17)
  for (const [i, n] of [360007, 1, codes.length, 360007].entries()) view.setUint32(21 + i * 4, n, true)
  codes.forEach((n, i) => view.setUint16(37 + i * 2, n, true))
  return bytes
}

test('checks exact LZW expansion without retaining bytes or progress', () => {
  const input = slot()
  const original = input.slice()
  expect(parseKanonDat(input)).toEqual({ format: 'Kanon.dat/LZW', count: 849, expanded: 360007 })
  expect(input).toEqual(original)
})

test('rejects a flipped checksum bit, a wrong tag and a one-byte truncation before decoding', () => {
  const flipped = slot()
  flipped[9] = flipped[9]! ^ 1
  expect(() => parseKanonDat(flipped)).toThrow('slot checksum')
  const wrongTag = slot()
  wrongTag[0] = 0
  expect(() => parseKanonDat(wrongTag)).toThrow('slot signature')
  expect(() => parseKanonDat(slot().subarray(0, -1))).toThrow('slot checksum')
})

// Keep malformed streams checksummed so the decoder reaches the structural checks.
function rehash(bytes: Uint8Array) {
  new DataView(bytes.buffer, bytes.byteOffset, bytes.length).setBigUint64(9, xxh64(bytes.subarray(17)), true)
  return bytes
}

test('rejects malformed headers, dictionary overflow, truncation, reserved and forward codes', () => {
  expect(() => parseKanonDat(rehash(slot().subarray(0, -1)))).toThrow('single block')
  expect(() => parseKanonDat(new Uint8Array(150000))).toThrow()
  for (const offset of [8, 17, 21, 25, 29, 33]) {
    const bytes = slot()
    bytes[offset] = 0xff
    expect(() => parseKanonDat(rehash(bytes))).toThrow()
  }
  for (const [i, value] of [
    [0, 257],
    [1, 256],
    [1, 258],
    [848, 0],
    [848, 1104],
  ] as const) {
    const bytes = slot()
    new DataView(bytes.buffer).setUint16(37 + i * 2, value, true)
    expect(() => parseKanonDat(rehash(bytes))).toThrow()
  }
})
