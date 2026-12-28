import { test as offlineTest, expect } from '@playwright/test'
import { test } from '@key-guides/e2e'
import { KANON_INFO_BYTES, xxh64 } from '@key-guides/kanon/slot'

test('calendar and local-only save inspection', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.method() + ' ' + r.url()))
  await page.goto('/en/guide/day/01-26')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('January 26')
  await expect(page.locator('main nav a[href$="/day/unknown-30"]')).toBeVisible()
  await expect(page.locator('main nav a[aria-current=page]')).toHaveAttribute('href', '/en/guide/day/01-26')
  await expect(page.locator('header button[aria-pressed]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Inspect local save' }).click()
  const dialog = page.getByRole('dialog')
  const input = dialog.locator('input')
  const { file, buffer } = sample()
  await input.setInputFiles({ ...file, buffer })
  await expect(dialog.getByRole('status')).toContainText('Sample slot')
  await input.setInputFiles({ ...file, buffer: Buffer.alloc(1) })
  await expect(dialog.getByRole('status')).toContainText('Unrecognized')
  expect(requests.filter((u) => !u.startsWith('GET ') || /\/(planner|search)\.json|sample\.info/.test(u))).toEqual([])
})

function sample() {
  const buffer = Buffer.alloc(KANON_INFO_BYTES)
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
  buffer.writeBigUInt64LE(xxh64(buffer.subarray(14)), 0)
  const file = { name: 'sample.info', mimeType: 'application/octet-stream' }
  return { file, buffer }
}

test('short date stays a 404 with localized recovery @server', async ({ request }) => {
  const res = await request.get('/ja/guide/day/26')
  expect(res.status()).toBe(404)
  expect(await res.text()).toContain('href="/ja/#calendar"')
})

offlineTest('cold offline decoder retries the original file after reconnection', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/en/guide/day/01-26')
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await page.getByRole('button', { name: 'Inspect local save' }).click()
  const dialog = page.getByRole('dialog')
  const input = dialog.locator('input')
  const { file, buffer } = sample()
  await context.setOffline(true)
  await input.setInputFiles({ ...file, buffer })
  await expect(dialog.getByRole('status')).toContainText('unavailable')
  await context.setOffline(false)
  await dialog.getByRole('button', { name: 'Retry' }).click()
  await expect(dialog.getByRole('status')).toContainText('Sample slot')
  expect(errors).toEqual([])
})
