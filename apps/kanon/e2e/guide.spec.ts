import { workerSuite, test } from '@key-guides/e2e'
import { expect } from '@playwright/test'
workerSuite('Kanon', 'common')

test('Makoto checks stop on the first matching answer', async ({ page }) => {
  await page.goto('/en/guide/makoto#seen236%2B219672')
  const dialog = page.getByRole('dialog')
  for (const [pick, next] of [
    ['seen166%2B173214%3A1', 'seen236%2B219712'],
    ['seen236%2B14444%3A1', 'seen236%2B219752'],
    ['seen236%2B165626%3A0', 'seen236%2B346060'],
  ]) {
    await expect(dialog.locator('a[href$="#' + pick + '"]')).toBeVisible()
    await expect(dialog.locator('a[href$="#seen236%2B228286"]')).toBeVisible()
    await dialog.locator('a[href$="#' + next + '"]').click()
  }
  await expect(dialog.locator('article h2')).toContainText('Makoto')
})
