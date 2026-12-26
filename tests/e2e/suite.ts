import { test as base, expect, type Page } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'

export const test = base.extend<{ monitor: void }>({
  monitor: [
    async ({ context }, use) => {
      const errors: string[] = []
      context.on('weberror', (e) => errors.push(e.error().message))
      context.on('console', (msg) => {
        if (msg.type() === 'error' || /hydrat|server rendered html/i.test(msg.text())) errors.push(msg.text())
      })
      await use()
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
function png(bytes: Buffer, width: number, height: number) {
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([width, height])
}

export function workerSuite(game: string, section: string) {
  const path = '/en/guide/' + section
  test('HTTP negotiation, cache variants and security @server', async ({ request }) => {
    const root = await request.get('/', {
      headers: { 'Accept-Language': 'fr, ja-JP;q=0.8, en;q=0.2' },
      maxRedirects: 0,
    })
    expect(root.status()).toBe(308)
    expect(root.headers().location).toBe('/ja/')
    expect(root.headers().vary).toContain('Accept-Language')
    const html = await request.get(path)
    expect(html.status()).toBe(200)
    expect(html.headers()).toMatchObject({
      'content-type': expect.stringContaining('text/html'),
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': expect.stringContaining('camera=()'),
      'x-frame-options': 'DENY',
      'content-security-policy': expect.stringContaining("frame-ancestors 'none'"),
      vary: expect.stringContaining('Accept'),
    })
    const head = await request.head(path)
    expect(head.status()).toBe(200)
    expect((await head.body()).length).toBe(0)
    expect((await request.get('/en/guide/missing')).status()).toBe(404)
    const direct = await request.get('/en/guide-markdown/' + section)
    const negotiated = await request.get(path, { headers: { Accept: 'text/markdown' } })
    for (const md of [direct, negotiated]) {
      expect(md.headers()['content-type']).toMatch(/^text\/markdown; charset=utf-8/i)
      expect(md.headers().vary).toContain('Accept')
      expect(await md.text()).toMatch(/^# .+\n\n## /)
    }
    expect(await negotiated.text()).toBe(await direct.text())
    expect((await request.get(path)).headers()['content-type']).toContain('text/html')
    expect(await (await request.get('/llms.txt')).text()).toContain('/en/guide-markdown/' + section)
    expect(await (await request.get('/sitemap.xml')).text()).toContain(path + '</loc>')
    expect(await (await request.get('/robots.txt')).text()).toContain('/sitemap.xml')
  })
  test('on-demand WASM social cards @server', async ({ request }) => {
    const redirect = await request.get('/zh/og/home.png?x=1', { maxRedirects: 0 })
    expect(redirect.status()).toBe(308)
    expect(redirect.headers().location).toBe('/zh/og/home.png')
    for (const url of ['/zh/og/home.png', '/en/og/guide/' + section + '.png']) {
      const card = await request.get(url)
      expect(card.status()).toBe(200)
      expect(card.headers()['content-type']).toBe('image/png')
      png(await card.body(), 1200, 630)
    }
  })
  test('one immutable publication, install icons and bounded precache @server', async ({ request }) => {
    const hashes = readdirSync('dist/client/publication')
    expect(hashes).toEqual([expect.stringMatching(/^[a-f0-9]{64}$/)])
    const manifest = await request.get('/publication/' + hashes[0] + '/manifest.json')
    expect(manifest.headers()['cache-control']).toContain('immutable')
    expect(await manifest.json()).toMatchObject({ game, hash: hashes[0] })
    const pwa = await (await request.get('/manifest.webmanifest')).json()
    expect(pwa.icons).toContainEqual(expect.objectContaining({ purpose: 'maskable', sizes: '512x512' }))
    for (const icon of pwa.icons) {
      const size = parseInt(icon.sizes)
      png(await (await request.get(icon.src)).body(), size, size)
    }
    const sw = readFileSync('dist/client/sw.js', 'utf8')
    const entries: { url: string }[] = JSON.parse(sw.match(/__SW_MANIFEST\s*=\s*(\[.*?\]);/)![1])
    expect(entries.map((e) => e.url).sort()).toEqual(['/favicon.ico', '/favicon.svg', '/offline.html'])
    expect(entries.reduce((sum, e) => sum + readFileSync('dist/client' + e.url).length, 0)).toBeLessThan(200000)
    expect(sw).not.toContain('.woff2')
  })
  test.describe('server rendering', () => {
    test.use({ javaScriptEnabled: false })
    test('localized documents and semantic content without JavaScript @server', async ({ page }) => {
      for (const [url, lang] of [
        ['/zh/', 'zh-CN'],
        [path, 'en'],
        ['/ja/about', 'ja'],
      ]) {
        expect((await page.goto(url))?.status()).toBe(200)
        await expect(page.locator('html')).toHaveAttribute('lang', lang)
        await expect(page).toHaveTitle(new RegExp(game))
        await expect(page.locator('main h1')).not.toBeEmpty()
        await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(url + '$'))
        await expect(page.locator('link[hreflang]')).toHaveCount(4)
        const graph = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText())['@graph']
        expect(graph.map((item: Record<string, string>) => item['@type'])).toContain(
          url === path ? 'Article' : 'WebSite',
        )
        await expect(page.locator(url === path ? 'main [data-kind=menu]' : 'main article p').first()).toBeVisible()
      }
    })
  })
  test('locale-specific styles and lazy data @server', async ({ page }) => {
    const urls: string[] = []
    page.on('request', (r) => urls.push(r.url()))
    for (const [url, expected] of [
      ['/en/', ''],
      ['/zh/about', 'sc'],
      ['/ja/', 'jp'],
    ]) {
      urls.length = 0
      await page.goto(url)
      await expect(page.locator('header button[aria-pressed]')).toHaveCount(1)
      await expect(page.locator('link[rel="stylesheet"][href*="plex-sans-"]')).toHaveCount(1)
      expect(urls.filter((u) => /plex-(sc|jp)-.*css/.test(u)).map((u) => u.match(/plex-(sc|jp)-/)![1])).toEqual(
        expected ? [expected] : [],
      )
      expect(urls.some((u) => /\/(planner|search)\.json/.test(u))).toBe(false)
    }
  })
  test('offline shell and visited article @server', async ({ page, context }) => {
    await page.goto('/en/')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    await page.goto('/en/about')
    const title = await page.title()
    await page.waitForFunction(async () => !!(await caches.match(location.href)))
    await context.setOffline(true)
    await page.reload()
    await expect(page).toHaveTitle(title)
    await expect(page.locator('header button[aria-pressed]')).toHaveCount(1)
    await page.goto('/en/staff')
    await expect(page).toHaveTitle(game + ' · Offline')
  })
  interactions(path)
}
async function ready(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('header button[aria-label="Toggle dark mode"]')).toHaveAttribute(
    'aria-pressed',
    /true|false/,
  )
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
function interactions(path: string) {
  test('references, history and repeated Locate', async ({ page }) => {
    await ready(page, path)
    const chart = page.getByRole('region', { name: 'Flowchart' })
    const menu = chart.locator('[data-kind=menu]').first()
    const dialog = page.getByRole('dialog')
    await menu.click()
    const heading = dialog.getByRole('heading').last()
    const title = await heading.innerText()
    await dialog.getByRole('link').first().click()
    await expect(heading).not.toHaveText(title)
    await dialog.getByRole('button', { name: /Back/ }).click()
    await expect(heading).toHaveText(title)
    await dialog.getByRole('button', { name: /Forward/ }).click()
    await expect(heading).not.toHaveText(title)
    await dialog.getByRole('button', { name: /Back/ }).click()
    for (let i = 0; i < 2; i++) {
      if (i) await menu.click()
      await page.locator('[role=region]').evaluate((el) => (el.scrollTop = el.scrollHeight))
      await dialog.getByRole('button', { name: 'Locate' }).click()
      await expect(menu).toBeInViewport()
      await expect(menu).toHaveAttribute('aria-current', 'step')
      await expect(menu).toBeFocused()
    }
  })
  test('lazy search, deep links, reading and persisted pin', async ({ page }) => {
    const urls: string[] = []
    page.on('request', (r) => urls.push(r.url()))
    await ready(page, path)
    expect(urls.some((u) => /\/(planner|search)\.json/.test(u))).toBe(false)
    await page.getByRole('button', { name: 'Search menus or prompts' }).click()
    await page.getByRole('textbox').fill('#1')
    const hit = page.getByRole('dialog').getByRole('link').first()
    const href = await hit.getAttribute('href')
    expect(urls.some((u) => u.endsWith('/search.json'))).toBe(true)
    await hit.click()
    await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible()
    const url = path + '?view=reading&node=' + href!.split('#')[1]
    await ready(page, url)
    await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tab', { name: 'Read' })).toHaveAttribute('aria-selected', 'true')
    const pin = page.getByRole('button', { name: 'Reading bookmark', exact: true }).first()
    await pin.click()
    await ready(page, path + '?view=reading')
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('tab', { name: 'Flowchart' }).click()
    await expect(page.getByRole('region')).toBeVisible()
  })
  test('goal, next step, undo and cross-tab persistence', async ({ page, context }) => {
    const peer = await context.newPage()
    for (const tab of [page, peer]) {
      await ready(tab, path)
      await tab.getByRole('button', { name: 'My Guide' }).click()
      await expect(tab.getByRole('button', { name: 'Start here' })).toBeEnabled()
    }
    const panel = page.getByRole('complementary')
    await panel.getByRole('button', { name: 'Start here' }).click()
    const [goal] = await panel.getByLabel('Choose a goal').selectOption({ index: 1 })
    await expect(peer.getByLabel('Choose a goal')).toHaveValue(goal)
    await expect(panel).toContainText('Next step')
    await panel.locator('button[data-status]').first().click()
    await peer.getByRole('button', { name: 'Undo last choice' }).click()
    await expect(panel.getByRole('button', { name: 'Undo last choice' })).toHaveCount(0)
    await ready(page, path)
    await page.getByRole('button', { name: 'My Guide' }).click()
    await expect(panel).toContainText('Confirmed progress')
  })
  test('saved theme applies before body content', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('theme', 'dark')
      const observer = new MutationObserver(() => {
        if (document.body) {
          document.body.dataset.initial = document.documentElement.dataset.theme
          observer.disconnect()
        }
      })
      observer.observe(document, { childList: true, subtree: true })
    })
    await ready(page, '/en/')
    await expect(page.locator('body')).toHaveAttribute('data-initial', 'dark')
    await page.getByRole('button', { name: 'Toggle dark mode' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  })
}
