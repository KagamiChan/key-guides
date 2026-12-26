import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import { precacheManifest } from '../vite-offline-plugin.ts'

test.each(['air', 'kanon'])('%s precaches only versioned shell bytes', (game) => {
  const root = 'apps/' + game + '/public'
  const entries = precacheManifest(root)
  expect(entries.map((e) => e.url).sort()).toEqual(['/favicon.ico', '/favicon.svg', '/offline.html'])
  let total = 0
  for (const { url, revision } of entries) {
    const bytes = readFileSync(root + url)
    total += bytes.length
    expect(revision).toBe(createHash('sha256').update(bytes).digest('hex'))
  }
  expect(total).toBeLessThan(200000)
})
