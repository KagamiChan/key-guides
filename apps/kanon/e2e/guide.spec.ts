import { readFileSync, readdirSync } from 'node:fs'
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

test('the first matching destination wins even when the score test runs', async ({ page, request }) => {
  const base = 'dist/client/publication/'
  const { graph } = JSON.parse(readFileSync(base + readdirSync(base)[0] + '/planner.json', 'utf8'))
  let row = graph.roots[0].row
  const picks = [...'00000001101000101000000000000000010001100001000100001'].map(Number).map((j) => {
    const { site, children } = graph.rows[row]
    row = children[j]
    return [site, j]
  })
  expect(row).toBe(12755)
  expect(graph.scores[row]).toBe(15)
  await page.addInitScript(
    (picks) =>
      localStorage.setItem('key-guides:Kanon:v1:history', JSON.stringify({ kind: 'confirmed', root: 0, picks })),
    picks,
  )
  const id = 'seen160+165324:0'
  for (const [lang, otherwise, checked, next] of [
    ['en', 'Otherwise, if', 'The points check ran', 'Next step'],
    ['zh', '否则，若', '已检查点数', '下一步'],
    ['ja', '上の条件に当てはまらず', 'ポイント判定は行われました', '次の一手'],
  ]) {
    await page.goto('/' + lang + '/guide/common?view=reading#' + encodeURIComponent(id))
    const dialog = page.getByRole('dialog')
    for (const view of [dialog, page.locator('section[id="' + id + '"]')]) {
      await expect(view).toContainText(otherwise)
      await expect(view).toContainText(checked)
      const result = view.locator('p').filter({ hasText: next })
      await expect(result.locator('a[href$="#seen160%2B192752"]')).toHaveCount(1)
      await expect(result.locator('a[href$="#seen160%2B210736"]')).toHaveCount(0)
    }
    expect(await (await request.get('/' + lang + '/guide-markdown/common')).text()).toContain(otherwise)
  }
})

test('Makoto shows only live callers and keeps the earlier bypass', async ({ page }) => {
  await page.goto('/en/guide/makoto')
  for (const pick of ['seen236+10306:1', 'seen236+14444:0', 'seen236+14444:1']) {
    await expect(page.locator('polyline[data-from="' + pick + '"]')).toHaveAttribute('data-to', 'seen236+87966')
  }
  await expect(page.locator('[id="seen236+79752:1"]')).toHaveCount(0)
  await page.goto('/en/guide/common#seen166%2B261490%3A1')
  await expect(page.getByRole('dialog').locator('a[href$="#seen236%2B115026"]')).toBeVisible()
})
