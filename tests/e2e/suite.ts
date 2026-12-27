import { test as base, expect, type Page } from '@playwright/test'
import { readdirSync } from 'node:fs'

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
  test('immutable delivery and install icons @server', async ({ request }) => {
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
  })
  test.describe('server rendering', () => {
    test.use({ javaScriptEnabled: false })
    test('reading offers reference paths without JavaScript @server', async ({ page, request }) => {
      await page.goto(path + '?view=reading')
      const link = page.getByRole('link', { name: 'Read the Markdown guide' })
      await expect(link).toBeVisible()
      await expect(link).toHaveAttribute('href', '/en/guide-markdown/' + section)
      await expect(page.locator('main')).not.toContainText('Loading…')
      expect(await (await request.get((await link.getAttribute('href'))!)).text()).toContain('Example path')
    })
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
    await page.evaluate(() => localStorage.setItem('theme', 'dark'))
    await context.setOffline(true)
    await page.reload()
    await expect(page).toHaveTitle(title)
    await expect(page.locator('header button[aria-pressed]')).toHaveCount(1)
    await page.goto('/en/staff')
    await expect(page).toHaveTitle(game + ' · Offline')
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  })
  test('search conceals event names until consent and opens a playable goal', async ({ page }) => {
    await ready(page, path)
    const word = game === 'AIR' ? 'redial' : 'taiyaki'
    const dialog = page.getByRole('dialog')
    async function search() {
      await page.keyboard.press('Control+k')
      await dialog.getByRole('button', { name: 'Event', exact: true }).click()
      await dialog.getByRole('textbox').fill(word)
    }
    await search()
    await expect(dialog.getByRole('status')).toContainText('0 results')
    await expect(dialog.getByRole('link')).toHaveCount(0)
    await page.keyboard.press('Escape')
    const toggle = page.getByRole('button', { name: 'Show spoilers' })
    await toggle.click()
    await search()
    await dialog.getByRole('link').filter({ hasText: word }).click()
    await dialog.getByRole('button', { name: 'Plan this event' }).click()
    const panel = page.getByRole('complementary')
    await panel.getByRole('button', { name: 'Start here' }).click()
    await expect(panel.getByLabel('Choose a goal')).toHaveValue(/^event:/)
    await expect(panel.locator('option:checked')).toContainText(word)
    await toggle.click()
    await expect(panel).not.toContainText(word)
    const steps = await panel
      .locator('details')
      .filter({ hasText: 'Example path' })
      .getByRole('link', { includeHidden: true })
      .count()
    expect(steps).toBeGreaterThan(0)
    for (let i = 0; i < steps; i++) await panel.locator('button[data-status]').filter({ hasText: '→' }).click()
    await expect(panel).toContainText('Event branch reached on this path')
  })
  test('the ending drawer and a resumed prefix agree on the last surviving answer', async ({ page }) => {
    const air = game === 'AIR'
    const goal = air ? 'seen501+483426' : 'seen401+340446'
    const menu = air ? 'seen501+330448' : 'seen166+37308'
    const pick = air ? 1 : 0
    const href = (id: string) => 'a[href$="#' + encodeURIComponent(id) + '"]'
    const dialog = page.getByRole('dialog')
    await ready(page, '/en/guide/' + (air ? 'kano' : 'nayuki') + '#' + encodeURIComponent(goal))
    const forced = dialog.locator(href(menu + ':' + pick)).first()
    await expect(forced).toHaveAttribute('data-status', 'forced')
    await expect(forced).not.toContainText(/optional/i)
    // Resume the actual displayed links, not a hand-maintained answer list.
    const steps = await forced
      .locator('..')
      .locator('a')
      .evaluateAll((links) =>
        links.map((a) => {
          const [site, j] = decodeURIComponent(new URL((a as HTMLAnchorElement).href).hash.slice(1)).split(':')
          return [site, Number(j)]
        }),
      )
    const picks = steps.slice(
      0,
      steps.findIndex(([id]) => id === menu),
    )
    expect(picks.length).toBe(air ? 66 : 41)
    await page.evaluate(
      ({ game, picks, goal }) => {
        const key = 'key-guides:' + game + ':v1:'
        localStorage.setItem(key + 'history', JSON.stringify({ kind: 'confirmed', root: 0, picks }))
        localStorage.setItem(key + 'goal', goal)
      },
      { game, picks, goal },
    )
    const save = air ? 'seen501+292662' : 'seen110+173686'
    const atSave = picks.findIndex(([site]) => site === save)
    expect(atSave).toBeGreaterThan(0)
    const key = 'key-guides:' + game + ':v1:history'
    await page.evaluate(
      ({ key, picks }) => localStorage.setItem(key, JSON.stringify({ kind: 'confirmed', root: 0, picks })),
      { key, picks: picks.slice(0, atSave) },
    )
    await ready(page, air ? '/en/guide/kano' : path)
    await page.getByRole('button', { name: 'My Guide' }).click()
    const panel = page.getByRole('complementary')
    await panel.getByRole('button', { name: 'Save points' }).click()
    await expect(dialog.locator(href(save))).toBeVisible()
    await page.keyboard.press('Escape')
    await page.evaluate(
      ({ key, picks }) => localStorage.setItem(key, JSON.stringify({ kind: 'confirmed', root: 0, picks })),
      { key, picks },
    )
    await ready(page, path)
    await page.getByRole('button', { name: 'My Guide' }).click()
    const arrow = panel.locator('button[data-status=forced]')
    await expect(arrow).toContainText('→')
    await panel.locator('button[data-status=trap]').click()
    await expect(panel).toContainText('First choice that lost the goal')
    const reload = panel.locator('p').filter({ hasText: 'reload here' })
    await expect(reload.locator(href(save))).toBeVisible()
    await expect(reload.locator(href(menu))).toBeVisible()
    await panel
      .locator(href(menu + ':' + (1 - pick)))
      .filter({ visible: true })
      .first()
      .click()
    await expect(dialog).toContainText('Excluded endings')
    await expect(dialog.locator(href(goal)).first()).toBeVisible()
    await page.keyboard.press('Escape')
    await panel.getByRole('button', { name: 'Undo guide choices back to this question' }).click()
    await expect(arrow).toContainText('→')
  })
  if (game === 'AIR')
    test('a return visit cannot send the player to the first visit', async ({ page }) => {
      await ready(page, path + '#' + encodeURIComponent('seen230+317108:0'))
      const detail = page.getByRole('dialog')
      await expect(detail).toContainText('Return visit')
      await expect(detail.getByRole('link', { name: /^#56\b/ })).toHaveCount(0)
      await expect(detail.locator('a[href$="#seen444%2B22870"]').first()).toBeVisible()
    })
  else
    test('a fresh Sayuri plan links the missing Mai clear', async ({ page }) => {
      await ready(page, path)
      await page.getByRole('button', { name: 'My Guide' }).click()
      const panel = page.getByRole('complementary')
      await panel.getByRole('button', { name: 'Start here' }).click()
      await panel.getByLabel('Choose a goal').selectOption('seen248+235764')
      const need = panel.getByRole('status').filter({ hasText: 'Clear record needed at start' })
      await need.locator('a[href$="#seen288%2B385918"]').click()
      await expect(page.getByRole('dialog').locator('article h2')).toContainText('Mai')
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
  test('keyboard companion and save picker handoff', async ({ page }) => {
    await ready(page, path)
    const trigger = page.getByRole('button', { name: 'My Guide' })
    const panel = page.getByRole('complementary')
    const gate = Promise.withResolvers<void>()
    await page.route('**/planner.json', async (route) => {
      await gate.promise
      await route.continue()
    })
    await trigger.press('Enter')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    gate.resolve()
    await expect(panel.getByRole('combobox', { name: 'Start here' })).toBeFocused()
    const save = panel.getByRole('button', { name: 'Save points' })
    await save.press('Enter')
    await page.getByRole('dialog').getByRole('link').first().press('Enter')
    await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(save).toBeFocused()
    await panel.getByRole('button', { name: 'Achievements' }).click()
    const names = await page
      .getByRole('dialog')
      .getByRole('checkbox')
      .evaluateAll((items) => items.map((item) => item.closest('label')?.textContent))
    expect(new Set(names).size).toBe(names.length)
  })

  test('search focus stays below the title in both directions after wrapping and paging', async ({ page }) => {
    await ready(page, path)
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('textbox')).toBeFocused()
    const more = dialog.getByRole('button', { name: 'Show more' })
    await expect(more).toBeVisible()
    for (const count of [40, 80]) {
      await dialog.getByRole('button', { name: 'Close' }).press('Shift+Tab')
      await expect(more).toBeFocused()
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Shift+Tab')
        const link = dialog.locator('a:focus')
        await expect(link).toBeInViewport({ ratio: 0.99 })
        expect(
          await link.evaluate(
            (el) =>
              el.getBoundingClientRect().top >=
              el.closest('[role=dialog]')!.querySelector('h2')!.parentElement!.getBoundingClientRect().bottom,
          ),
        ).toBe(true)
      }
      await page.keyboard.press('Tab')
      await expect(dialog.locator('a:focus')).toBeInViewport({ ratio: 0.99 })
      if (count === 40) {
        await more.click()
        await expect(dialog.getByRole('link')).toHaveCount(80)
      }
    }
  })

  test('ending visibility follows the reader across the chart and reading view', async ({ page }) => {
    await ready(page, path)
    const ending = page.locator('[data-kind=ending]').first()
    const title = ending.locator('span').last()
    const safe = (await title.textContent())!
    const toggle = page.getByRole('button', { name: 'Show spoilers' })
    await toggle.click()
    await expect(title).not.toHaveText(safe)
    const full = (await title.textContent())!
    await page.getByRole('tab', { name: 'Read' }).click()
    await expect(page.locator('article h2').filter({ hasText: full })).toHaveCount(1)
    await toggle.click()
    await expect(page.locator('article h2').filter({ hasText: safe })).toHaveCount(1)
    await expect(page.locator('main')).not.toContainText(full)
    await expect(page.locator('main')).not.toContainText(/\bR\d+\s*(?:!=|==|<=)|\bEnding \d+\b|Script marker/)
  })
  test('Locate follows a choice to the next menu', async ({ page }) => {
    await ready(page, path)
    const chart = page.getByRole('region', { name: 'Flowchart' })
    const dialog = page.getByRole('dialog')
    const menus = chart.locator('[data-kind=menu]')
    await menus.first().press('Enter')
    await dialog.getByRole('link').first().press('Enter')
    await dialog.getByRole('link', { name: /^#2(?: ·|$)/ }).press('Enter')
    await dialog.getByRole('button', { name: 'Locate' }).press('Enter')
    const target = menus.nth(1)
    await expect(target).toBeFocused()
    await expect(target).toHaveAttribute('aria-current', 'step')
    await expect(target).toBeInViewport({ ratio: 1 })
    await expect(chart.locator('[aria-current=step]')).toHaveCount(1)
  })
  test('references, history and repeated Locate', async ({ page }) => {
    await ready(page, path)
    const chart = page.getByRole('region', { name: 'Flowchart' })
    const menu = chart.locator('[data-kind=menu]').first()
    const dialog = page.getByRole('dialog')
    expect(
      await chart
        .locator('[data-kind]')
        .evaluateAll((cards) =>
          cards
            .filter((c) => c.scrollHeight > c.clientHeight || c.scrollWidth > c.clientWidth)
            .map((c) => c.parentElement?.id),
        ),
    ).toEqual([])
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
    await page.getByRole('button', { name: 'Search the guide' }).click()
    await page.getByRole('textbox').fill('#1')
    const hit = page.getByRole('dialog').getByRole('link').first()
    const href = await hit.getAttribute('href')
    expect(urls.some((u) => u.endsWith('/search.json'))).toBe(true)
    await hit.click()
    await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Search the guide' })).toBeFocused()
    const url = path + '?view=reading&node=' + href!.split('#')[1]
    await ready(page, url)
    await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tab', { name: 'Read' })).toHaveAttribute('aria-selected', 'true')
    const pin = page.getByRole('button', { name: 'Reading bookmark', exact: true }).first()
    await pin.click()
    await page.reload()
    await expect(page.getByRole('dialog', { name: 'Details' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('tab', { name: 'Flowchart' }).click()
    await expect(page.getByRole('region')).toBeVisible()
    await page.getByRole('tab', { name: 'Read' }).click()
    await page.getByLabel('Language').selectOption('ja')
    await expect(page).toHaveURL(
      (u) =>
        u.pathname === path.replace('/en/', '/ja/') &&
        u.searchParams.get('view') === 'reading' &&
        u.searchParams.get('node') === decodeURIComponent(href!.split('#')[1]),
    )
    await expect(page.getByRole('dialog').locator('article h2')).toContainText('#1')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tab').last()).toHaveAttribute('aria-selected', 'true')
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
    const arrow = panel.locator('button[data-status]').filter({ hasText: '→' })
    await arrow.click()
    await expect(panel).toContainText('#2')
    await expect(arrow).toHaveCount(1)
    await peer.getByRole('button', { name: 'Undo last guide choice' }).click()
    await expect(panel.getByRole('button', { name: 'Undo last guide choice' })).toHaveCount(0)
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
