import { expect } from '@playwright/test'
import { test } from '@key-guides/e2e'

test('calendar and local-only save inspection', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.method() + ' ' + r.url()))
  await page.goto('/en/guide/day/26')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('January 26')
  await expect(page.locator('main nav a[href*="/day/"]')).toHaveCount(24)
  await expect(page.locator('header button[aria-pressed]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Inspect local save' }).click()
  const dialog = page.getByRole('dialog')
  const input = dialog.locator('input')
  const slotScript = /\/slot-.*\.js$/
  expect(requests.some((u) => slotScript.test(u))).toBe(false)
  const buffer = Buffer.alloc(3628)
  buffer.writeUInt32LE(3600, 8)
  buffer.writeUInt16LE(3, 12)
  buffer.writeUInt16LE(128, 14)
  buffer.write('Kanon', 16)
  for (const offset of [144, 1300, 2456]) {
    buffer.writeUInt16LE(128, offset)
    buffer.write('Sample slot', offset + 2)
    buffer.writeUInt16LE(1024, offset + 130)
  }
  buffer.writeUInt16LE(2026, 3612)
  buffer.writeUInt16LE(1, 3614)
  buffer.writeUInt16LE(26, 3616)
  const file = { name: 'sample.info', mimeType: 'application/octet-stream' }
  await input.setInputFiles({ ...file, buffer })
  await expect(dialog.getByRole('status')).toContainText('Sample slot')
  expect(requests.some((u) => slotScript.test(u))).toBe(true)
  await input.setInputFiles({ ...file, buffer: Buffer.alloc(1) })
  await expect(dialog.getByRole('status')).toContainText('Unrecognized')
  expect(requests.filter((u) => !u.startsWith('GET ') || /\/(planner|search)\.json|sample\.info/.test(u))).toEqual([])
})
