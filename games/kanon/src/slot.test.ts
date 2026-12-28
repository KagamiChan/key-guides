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
  // Independent Python xxhash.xxh64 vector over bytes 14 through EOF.
  view.setBigUint64(0, 0xf42a935643e8a390n, true)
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

test('checks the info checksum through padding and the last timestamp byte', () => {
  for (const offset of [0, 143, 3627]) {
    const bytes = info()
    bytes[offset] = bytes[offset]! ^ 1
    expect(() => parseKanonInfo(bytes)).toThrow('info checksum')
  }
})

test('rejects wrong edition, bad lengths, invalid UTF-8 and impossible dates', () => {
  function rehashInfo(bytes: Uint8Array) {
    new DataView(bytes.buffer).setBigUint64(0, xxh64(bytes.subarray(14)), true)
    return bytes
  }
  expect(() => parseKanonInfo(info().subarray(1))).toThrow()
  for (const offset of [8, 12, 14, 16, 144, 1300 + 130, 2456 + 2, 276, 3616, 3618, 3627]) {
    const bytes = info()
    bytes[offset] = 255
    expect(() => parseKanonInfo(rehashInfo(bytes))).toThrow()
  }
  expect(() => parseKanonInfo(rehashInfo(info().fill(65, 146, 274)))).toThrow()
  const badDay = info()
  badDay[3616] = 30
  expect(() => parseKanonInfo(rehashInfo(badDay))).toThrow()
})

function packed(blocks: { codes: number[]; size: number }[]) {
  const codes = blocks.flatMap((block) => block.codes)
  const total = blocks.reduce((sum, block) => sum + block.size, 0)
  const start = 29 + 8 * blocks.length
  const bytes = new Uint8Array(start + 2 * codes.length)
  const view = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode('SAVEDATA\0'), 0)
  bytes.set(new TextEncoder().encode('LZW\0'), 17)
  view.setInt32(21, total, true)
  view.setInt32(25, blocks.length, true)
  blocks.forEach(({ codes, size }, i) => {
    view.setInt32(29 + i * 8, codes.length, true)
    view.setInt32(33 + i * 8, size, true)
  })
  codes.forEach((n, i) => view.setUint16(start + i * 2, n, true))
  return rehash(bytes)
}

function slot() {
  // 1 + ... + 848 + 31 bytes. Exercise the special next-free code, then reuse a phrase.
  const codes = [65, ...Array.from({ length: 847 }, (_, i) => i + 257), 286]
  return packed([{ codes, size: 360007 }])
}

test('checks exact LZW expansion without retaining bytes or progress', () => {
  const input = slot()
  // Independent Python xxhash.xxh64 vector over bytes 17 through EOF.
  expect(new DataView(input.buffer).getBigUint64(9, true)).toBe(0x41f788c1bbb4d7edn)
  const original = input.slice()
  expect(parseKanonDat(input)).toEqual({ format: 'Kanon.dat/LZW', count: 849, expanded: 360007 })
  expect(input).toEqual(original)
})

test('accepts variable expanded sizes from early and late scenarios', () => {
  // Synthetic repetitions sized to match observed slots.
  for (const size of [42470, 359987, 415857]) {
    const codes = [65]
    let remaining = size - 1
    while (remaining > codes.length) {
      codes.push(256 + codes.length)
      remaining -= codes.length
    }
    if (remaining) codes.push(remaining === 1 ? 65 : 255 + remaining)
    expect(parseKanonDat(packed([{ codes, size }])).expanded).toBe(size)
  }
})

test('resets the dictionary and checks each block even when the total matches', () => {
  const first = { codes: [65, 257, 258], size: 6 }
  const second = { codes: [66, 257], size: 3 }
  expect(parseKanonDat(packed([first, second]))).toEqual({ format: 'Kanon.dat/LZW', count: 5, expanded: 9 })
  expect(() => parseKanonDat(packed([first, { codes: [258], size: 3 }]))).toThrow('LZW code')
  expect(() =>
    parseKanonDat(
      packed([
        { ...first, size: 5 },
        { ...second, size: 4 },
      ]),
    ),
  ).toThrow()
})

test('bounds the block table and each dictionary independently', () => {
  const block = { codes: [42], size: 1 }
  expect(parseKanonDat(packed(Array(256).fill(block))).expanded).toBe(256)
  expect(() => parseKanonDat(packed(Array(257).fill(block)))).toThrow()
  const full = { codes: Array(65277).fill(42), size: 65277 }
  expect(parseKanonDat(packed([full, full])).count).toBe(130554)
  expect(() => parseKanonDat(packed([{ codes: [...full.codes, 42], size: 65278 }]))).toThrow()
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
  expect(() => parseKanonDat(rehash(slot().subarray(0, -1)))).toThrow('length')
  for (const [offset, value] of [
    [25, 0],
    [25, 256],
    [21, 360008],
    [29, 0],
    [33, -1],
  ] as const) {
    const bytes = slot()
    new DataView(bytes.buffer).setInt32(offset, value, true)
    expect(() => parseKanonDat(rehash(bytes))).toThrow('Invalid Kanon save')
  }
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
