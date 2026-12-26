import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
  const logs = await page.consoleMessages()
  const errors = logs.filter((message) => message.type() === 'error' || /hydrat/i.test(message.text()))
  expect(errors.map((message) => message.text())).toEqual([])
})

async function visit(page: Page, route: string) {
  const menu = page.locator('.menu-toggle')
  if (await menu.isVisible()) await menu.click()
  await page.locator(`.kg-mast a[href="#/en/${route}"]:visible`).click()
  await expect(page).toHaveURL(new RegExp('#/en/' + route + '$'))
}

async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
  const sections = page.locator('.kg-mast, .guide-tools, .book, .kg-book-body, .kg-sheet [role=region]')
  for (const section of await sections.all()) {
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
}

function slot() {
  const bytes = Buffer.alloc(3628)
  bytes.writeUInt32LE(3600, 8)
  bytes.writeUInt16LE(3, 12)
  bytes.writeUInt16LE(128, 14)
  bytes.write('Kanon', 16)
  for (const at of [144, 1300, 2456]) {
    bytes.writeUInt16LE(128, at)
    bytes.write('January 8', at + 2)
    bytes.writeUInt16LE(1024, at + 130)
    bytes.write('hidden preview', at + 132)
  }
  bytes.writeUInt16LE(2025, 3612)
  bytes.writeUInt16LE(12, 3614)
  bytes.writeUInt16LE(25, 3616)
  return bytes
}

test('winter metadata and offline navigation survive a cold reload', async ({ page, context }) => {
  await page.goto('/favicon.svg')
  await page.evaluate(async () => {
    await caches.open('key-guides-kanon-old')
    await caches.open('unrelated')
  })
  await page.goto('/?lang=en')
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', '/favicon.svg')
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest')
  await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /Kanon/)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /Kanon/)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /\S/)
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', '/og.svg')
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  const keys = await page.evaluate(() => caches.keys())
  expect(keys).toContain('unrelated')
  expect(keys.filter((key) => key.startsWith('key-guides-kanon-'))).toEqual([
    expect.stringMatching(/^key-guides-kanon-[a-f0-9]{20}$/),
  ])
  await context.setOffline(true)
  const response = await page.goto('/?lang=en&day=26#read')
  expect(response?.fromServiceWorker()).toBe(true)
  await expect(page.locator('h1')).toHaveText('January 26')
  await expect(page.locator('.kg-reading')).toContainText('#118')
  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json())
  expect(manifest).toMatchObject({ start_url: '/', display: 'standalone', icons: [{ src: '/favicon.svg' }] })
  for (const url of ['/favicon.svg', '/og.svg']) {
    expect(
      await page.evaluate(async (src) => {
        const image = new Image()
        image.src = src
        await image.decode()
        return image.naturalWidth
      }, url),
    ).toBeGreaterThan(0)
  }
  await visit(page, 'about')
  await page.getByRole('link', { name: 'Read the assessment' }).click()
  await expect(page.locator('body')).toContainText('Kanon offline assessment')
})

test('Reading exports localized Markdown and About handles clipboard denial', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ colorScheme: info.project.name === 'mobile' ? 'dark' : 'light' })
  await page.goto('/?lang=en#read')
  // Keep clipboard writes inside this test, including on shared desktop runners.
  let copied = ''
  await page.exposeFunction('captureCopy', (text: string) => {
    copied = text
  })
  await page.evaluate(() => {
    navigator.clipboard.writeText = Reflect.get(window, 'captureCopy')
  })
  const controls = page.locator('.markdown-export')
  for (const [lang, download, copy, first] of [
    ['zh', '下载 .md', '复制 Markdown', '继续睡觉'],
    ['ja', '.md をダウンロード', 'Markdown をコピー', 'このまま寝る'],
    ['en', 'Download .md', 'Copy Markdown', 'Keep sleeping'],
  ] as const) {
    await page.locator('.kg-locale select').selectOption(lang)
    await checkWidth(page)
    await expect(controls.locator('button').first()).toBeHidden()
    await controls.locator('summary').click()
    await expect(controls.locator('strong')).toBeVisible()
    expect(await controls.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    if (lang === 'en') await page.screenshot({ path: info.outputPath('markdown.png') })
    const pending = page.waitForEvent('download')
    await controls.getByRole('button', { name: download }).click()
    const file = await pending
    expect(file.suggestedFilename()).toBe(`kanon-${lang}.md`)
    const md = await readFile(await file.path(), 'utf8')
    expect(md).toContain(`1. **${first}**`)
    expect(md).toContain('### #163 ')
    await controls.getByRole('button', { name: copy }).click()
    await expect(controls.getByRole('status')).not.toBeEmpty()
    expect(copied).toBe(md)
  }
  await visit(page, 'about')
  await controls.getByText('Export full guide').click()
  await expect(controls.getByRole('button', { name: 'Download .md' })).toBeVisible()
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error('Clipboard denied')
    }
  })
  await controls.getByRole('button', { name: 'Copy Markdown' }).click()
  await expect(controls.getByRole('status')).toContainText('Could not copy')
  const download = page.waitForEvent('download')
  await controls.getByRole('button', { name: 'Download .md' }).click()
  await download
  await expect(controls.getByRole('status')).toHaveText('Download requested · kanon-en.md')
  await checkWidth(page)
})

for (const first of ['run', 'achievement']) {
  test(`two tabs preserve both checkboxes and the full run with ${first} first`, async ({ page, context }) => {
    const other = await context.newPage()
    await page.goto('/?lang=en')
    await page.locator('button[data-tab=guide]').click()
    await other.goto('/#/en/achievements')
    await other.getByLabel('Show spoilers').check()
    const daily = other.getByRole('checkbox', { name: 'Daily Life' })
    await expect(daily).toBeVisible()
    if (first === 'achievement') await daily.check()
    const flags = page.locator('.bits select')
    const goal = page.locator('.goal select')
    await flags.last().selectOption('1')
    await flags.first().selectOption('0')
    await goal.selectOption('seen248+235764')
    await page.getByLabel('Show spoilers').check()
    for (let n = 1; n <= 4; n++) {
      await page.locator('[data-answer="0"]').click()
      await expect(page.locator('.stats')).toContainText('Confirmed ' + n)
    }
    if (first === 'run') await daily.check()
    await page.reload()
    await page.locator('button[data-tab=guide]').click()
    await expect(page.locator('.stats')).toContainText('Confirmed 4')
    await expect(flags.last()).toHaveValue('1')
    await expect(flags.first()).toHaveValue('0')
    await expect(goal).toHaveValue('seen248+235764')
    await expect(page.getByLabel('Hide spoilers')).toBeChecked()
    await visit(page, 'achievements')
    await page.getByLabel('Show spoilers').check()
    await expect(page.getByRole('checkbox', { name: 'Daily Life' })).toBeChecked()
    await page.getByRole('checkbox', { name: 'Melting Snow' }).check()
    await expect(other.getByRole('checkbox', { name: 'Melting Snow' })).toBeChecked()
    await other.reload()
    await expect(other.getByRole('status')).toContainText('2 / 14')
    await visit(other, 'guide')
    await other.locator('button[data-tab=progress]').click()
    await expect(other.locator('.stats')).toContainText('Confirmed 4')
    await expect(other.locator('.history > .log')).toHaveCount(4)
    expect(await other.pageErrors()).toEqual([])
    await other.close()
  })
}

test('the optional first route explains the notebook and both prior clears before planning', async ({ page }) => {
  await page.goto('/?lang=en')
  const entry = page.locator('.first-run')
  await expect(entry).toContainText('Makoto → Shiori → Mai → Sayuri → Nayuki → Ayu')
  await expect(entry).toContainText('#31')
  await expect(entry).toContainText('#118')
  await expect(entry).toContainText('#85')
  await entry.getByRole('button').click()
  await expect(page.locator('.goal select')).toHaveValue('seen236+346060')
  await expect(page.locator('.stats')).toContainText('Confirmed 0')
  for (const flag of await page.locator('.bits select').all()) await expect(flag).toHaveValue('unknown')
})

test('two tabs track lifetime exits and replan unfinished goals without revealing names', async ({ page, context }) => {
  const other = await context.newPage()
  for (const tab of [page, other]) {
    await tab.goto('/?lang=en')
    await tab.locator('button[data-tab=progress]').click()
    await tab.locator('.exits summary').click()
    await expect(tab.locator('.exits .log')).toHaveCount(11)
    await expect(tab.locator('.exits')).not.toContainText('Common Bad Ending')
  }
  await Promise.all([page.locator('.exits input').first().check(), other.locator('.exits input').last().check()])
  await expect(page.locator('.exits summary')).toContainText('2 / 11')
  await other.close()
  await page.reload()
  await page.locator('button[data-tab=progress]').click()
  await page.locator('.exits summary').click()
  await expect(page.locator('.exits input').last()).toBeChecked()
  await page.locator('.events summary').click()
  await page.locator('.events input').first().check()
  await page.getByLabel('Unfinished goals only').check()
  await expect(page.locator('.exits .log')).toHaveCount(9)
  await expect(page.locator('.events .log')).toHaveCount(40)
  await page.locator('.exits .log button').first().click()
  await expect(page.locator('.goal select')).toHaveValue('seen412+307348')
  await expect(page.locator('.goal optgroup option')).toHaveCount(49)
  await expect(page.locator('.goal')).not.toContainText('Bad Ending')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('key-guide.kanon.progress.v1')!))
  expect(saved).toMatchObject({ mai: 'unknown', nayuki: 'unknown', visits: [], achievements: [] })
  expect(saved.exits).toHaveLength(2)
})

test('a checked exit survives a reload while the progress lock is pending', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('button[data-tab=progress]').click()
  await page.locator('.exits summary').click()
  await page.evaluate(
    () =>
      new Promise<void>((ready) => {
        void navigator.locks.request('key-guide.kanon.progress.v1', () => {
          ready()
          return new Promise(() => {}) // The browser releases the lock on reload.
        })
      }),
  )
  await page.locator('.exits input').first().check()
  await page.reload()
  await page.locator('button[data-tab=progress]').click()
  await expect(page.locator('.exits summary')).toContainText('1 / 11')
})

test('event #3.1 stops after three picks and keeps the continuation optional', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('button[data-tab=guide]').click()
  await page.locator('.goal select').selectOption('event/unpacking-spill')
  for (const [i, answer] of [0, 1, 0].entries()) {
    await expect(page.locator('.plan h3')).toHaveText('Picks to event · ' + (3 - i))
    await page.locator('[data-answer="' + answer + '"]').click()
  }
  await expect(page.locator('.goal')).toContainText('Event reached')
  await expect(page.locator('.goal')).not.toContainText('Next ·')
  await expect(page.locator('.confirm .kg-plan')).toHaveCount(0)
  const continuation = page.locator('.continuation')
  await expect(continuation.locator(':scope > summary')).toContainText('42')
  await expect(continuation.locator('button').first()).toBeHidden()
  await continuation.locator(':scope > summary').click()
  await expect(continuation.locator('button').first()).toContainText('#4.1')
  await page.locator('button[data-tab=progress]').click()
  await page.locator('.events > summary').click()
  const event = page.locator('.events .log').filter({ hasText: '#3.1' })
  await event.getByRole('checkbox').check()
  await expect(page.locator('.events > summary')).toContainText('1 / 41')
  await page.reload()
  await page.locator('button[data-tab=progress]').click()
  await page.locator('.events > summary').click()
  await expect(event.getByRole('checkbox')).toBeChecked()
  await event.getByRole('button').click()
  await expect(page.locator('.goal')).toContainText('Event reached')
})

test('the fireworks step and answer show the ME choice without spoilers', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('button[data-tab=guide]').click()
  await page.locator('.goal select').selectOption('event/quiet-prank-week')
  await page.locator('.plan > details > summary').filter({ hasText: 'January 13' }).click()
  const step = page.locator('.plan button').filter({ hasText: '#60.1' })
  await expect(step).toContainText('ME players choose #60.2')
  await step.click()
  await expect(page.locator('.kg-sheet')).toContainText('ME players choose #60.2')
})

test('save points reveal only one fork unless guide spoilers are enabled', async ({ page }) => {
  await page.goto('/?lang=en')
  const saves = page.getByRole('button', { name: 'Save points' })
  await saves.click()
  const dialog = page.locator('.kg-book-dialog')
  await expect(dialog).toContainText('All-endings roadmap')
  await expect(dialog).toContainText('#118 requires Mai’s good ending')
  await expect(dialog).toContainText('January 29 · #162')
  await expect(dialog.locator('ol')).toHaveCount(0)
  await dialog.getByRole('button', { name: /Reveal outcomes · January 27 · #150/ }).click()
  await expect(dialog).toContainText('Ayu’s Good Ending')
  await expect(dialog.locator('ol')).toHaveCount(1)
  await expect(dialog).not.toContainText('Shiori’s Bad Ending')
  await page.keyboard.press('Escape')
  await page.locator('button[data-tab=guide]').click()
  await page.getByLabel('Show spoilers').check()
  await expect(page.getByLabel('Hide spoilers')).toBeChecked()
  await saves.click()
  await expect(dialog.locator('ol')).toHaveCount(10)
  await expect(dialog).toContainText('Shiori’s Bad Ending')
})

test('Common offers nine recovery sources without a recorded run', async ({ page }) => {
  await page.goto('/?lang=en&route=common')
  const list = page.locator('.workspace > .recovery')
  await expect(list.getByRole('heading')).toHaveText('Where did the run end?')
  await expect(list.locator('details')).toHaveCount(9)
  const study = list.locator('details').filter({ hasText: '#134' })
  await expect(study.locator('p').first()).toBeHidden()
  await study.locator('summary').click()
  await expect(study.locator('strong')).toHaveCount(3)
  await expect(study).toContainText('You declined on the 21st')
  const shopping = list.locator('details').filter({ hasText: '#96 ' })
  await shopping.locator('summary').click()
  await shopping.getByRole('button', { name: /#95.1/ }).click()
  await expect(page.locator('.kg-sheet h3')).toContainText('#95')
  await expect(page.locator('h1')).toHaveText('January 19')
})

test('Locate keeps both answers visible with their own January 19 menu', async ({ page }) => {
  await page.goto('/?lang=en')
  for (const [n, a, b] of [
    [99, 'Toss the natto', 'Grab the natto'],
    [151, 'Have a snowball fight', 'Do something else'],
  ] as const) {
    await page.locator('.search-toggle').click()
    await page.locator('input[type=search]').fill('#' + n)
    await page.locator('.results button').first().click()
    await page.locator('.locate').click()
    await page.evaluate(() => document.fonts.ready)
    const current = page.locator('.kg-node[aria-current]')
    await expect(current).toContainText('#' + n)
    await expect(current).toBeInViewport({ ratio: 1 })
    for (const [i, answer] of [a, b].entries()) {
      const choice = page.locator('[data-kind="choice-option"]').filter({ hasText: answer })
      await expect(choice).toContainText('#' + n + '.' + (i + 1))
      await expect(choice).toBeInViewport({ ratio: 1 })
    }
  }
})

// This test intercepts the JS bundle before React starts. A worker could serve it first.
const withoutWorker = test.extend({ serviceWorkers: 'block' })
withoutWorker('Steam walkthrough', async ({ page, context }, info) => {
  const mobile = info.project.name === 'mobile'
  const find = (css: string) => page.locator(css)
  await page.goto('/?lang=en')
  await expect(find('h1')).toHaveText('January 7')
  await checkWidth(page)
  await page.screenshot({ path: 'out/' + info.project.name + '.png' })
  const html = find('html')
  async function theme(value: string) {
    const toggle = find('.kg-controls button')
    await toggle.click()
    expect(
      await toggle.evaluate((button) => {
        const style = getComputedStyle(button)
        return style.backgroundColor !== style.color
      }),
    ).toBe(true)
    await find('input[value="' + value + '"]').check()
    await page.keyboard.press('Escape')
  }
  await theme('light')
  await expect(html).toHaveAttribute('data-theme', 'light')
  await theme('dark')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(find('meta[data-kg-mode=light]')).toHaveAttribute('content', '#11172a')
  // Pause the client bundle to check the head script independently.
  await page.route('**/*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.reload()
  await expect(find('#root')).toHaveText('Kanon')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.unroute('**/*.js')
  await page.reload()
  await expect(find('h1')).toHaveText('January 7')
  await page.screenshot({ path: 'out/' + info.project.name + '-dark.png' })
  const other = await context.newPage()
  await other.goto('/')
  await other.evaluate(() => localStorage.removeItem('key-guide.kanon.appearance.v1'))
  await expect(html).not.toHaveAttribute('data-theme', /.+/)
  await other.close()
  for (const lang of ['zh', 'ja', 'en']) {
    await find('.kg-locale select').selectOption(lang)
    await expect(html).toHaveAttribute('lang', lang)
    for (const index of [0, 1]) {
      await expect(find('[data-node="seen050+14070/' + index + '"]')).toBeInViewport({ ratio: 1 })
    }
  }
  await expect(find('.kg-rail li')).toHaveCount(24)
  if (mobile) await find('.pickers select').first().selectOption('30')
  else await find('.kg-rail button').last().click()
  await expect(find('h1')).toHaveText('January 30')
  if (mobile) await find('.pickers select').last().selectOption('ayu')
  else await find('[data-route=ayu]').click()
  await expect(find('h1')).toContainText('Ayu')
  await find('.modes button').last().click()
  await expect(find('.kg-reading article').first()).toBeVisible()
  await find('.modes button').first().click()
  await find('.kg-node').first().click()
  await expect(find('.kg-sheet')).toBeVisible()
  await find('.kg-sheet .kg-link').first().click()
  await find('.kg-sheet button[aria-label=Back]').click()
  await find('.kg-sheet .kg-close').click()
  await find('.search-toggle').click()
  await find('input[type=search]').fill('＃８５')
  await find('.results button').first().click()
  await expect(find('.kg-sheet h3')).toContainText('#85')
  await find('.locate').click()
  await expect(find('.kg-node[aria-current]')).toBeInViewport()
  await find('.kg-scroller').focus()
  await page.keyboard.press('-')
  await expect(find('.kg-chart output')).toHaveText('75%')
  await page.goto('/?lang=en#59.2')
  await expect(find('.kg-sheet .score')).toHaveText('Ayu +2')
  await expect(find('.kg-sheet h3')).not.toContainText('6005')
  await expect(find('.evidence code')).toBeHidden()
  await expect(find('.evidence code')).toContainText('6005')
  await page.keyboard.press('Escape')
  await expect(find('.kg-sheet')).toHaveCount(0)
  for (const index of [0, 1]) {
    const badge = find('[data-node="seen130+158864/' + index + '"] .score')
    await expect(badge).toBeInViewport({ ratio: 1 })
    await expect(badge).toHaveText('Ayu +' + (index + 1))
  }
  await find('button[data-tab=guide]').click()
  await expect(find('.companion optgroup option')).toHaveCount(52)
  await expect(find('.gates')).toContainText('Unknown')
  for (const v of ['0', '1']) {
    for (const select of await find('.bits select').all()) await select.selectOption(v)
    const status = v === '1' ? 'Available' : 'Locked'
    await expect(find('.gates')).toContainText('#85 · ' + status)
    await expect(find('.gates')).toContainText('#118 / Sayuri · ' + status)
  }
  await find('.companion select').first().selectOption('seen248+235764')
  await expect(find('.plan')).toContainText('Shortest path · 67')
  await expect(find('.plan details button')).toHaveCount(67)
  await page.screenshot({ path: 'out/plan-' + info.project.name + '.png' })
  await page.getByLabel('Show spoilers').check()
  await expect(find('.companion option:checked').first()).toContainText('Sayuri’s ending')
  await find('[data-answer="0"]').click()
  await expect(find('.stats')).toContainText('Confirmed 1')
  await find('button[data-tab=routes]').click()
  if (mobile) await find('.pickers select').first().selectOption('7')
  else await find('.kg-rail button').first().click()
  const join = (index: number) => find('.kg-wires path[data-from="seen050+14070/' + index + '"]')
  await expect(join(0)).toHaveAttribute('stroke', 'var(--focus-ring)')
  await expect(join(1)).not.toHaveAttribute('stroke', 'var(--focus-ring)')
  await expect(join(0)).toHaveCSS('stroke-width', '3px')
  await page.reload()
  await find('button[data-tab=progress]').click()
  await expect(find('.stats')).toContainText('Confirmed 1')
  const progress = () => page.evaluate(() => localStorage.getItem('key-guide.kanon.progress.v1'))
  const before = await progress()
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await find('input[type=file]')
    .first()
    .setInputFiles([
      { name: 'data001.info', mimeType: 'application/octet-stream', buffer: slot() },
      { name: 'data002.info', mimeType: 'application/octet-stream', buffer: Buffer.alloc(5) },
    ])
  await expect(find('.kg-slot')).toContainText('January 8')
  await expect(find('.kg-slot')).toContainText('2025-12-25')
  await expect(find('.kg-slot')).toContainText('seen080')
  await expect(find('.slots')).not.toContainText('hidden preview')
  await expect(find('.slots')).toContainText('Unsupported or corrupt')
  expect(await progress()).toEqual(before)
  expect(requests).toEqual([])
  await page.getByText('Browse January 8').click()
  await expect(find('h1')).toHaveText('January 8')
  expect(await progress()).toEqual(before)
})

test('reading pins jump across dates and survive reload independently of answers', async ({ page }, info) => {
  await page.goto('/?lang=en&day=18#read')
  const menu = page
    .locator('.kg-reading article[data-kind=choice-menu]')
    .filter({ has: page.locator('h3', { hasText: '#85 ' }) })
  const pin = menu.locator('h3 + .kg-pin')
  await pin.click()
  await expect(page.locator('.kg-resume')).toContainText('#85')
  await menu.locator('h3 button').click()
  const detail = page.locator('.kg-sheet .kg-pin')
  await expect(detail).toHaveAttribute('aria-pressed', 'true')
  await detail.click()
  await expect(page.locator('.kg-resume')).toHaveCount(0)
  await detail.click()
  await page.keyboard.press('Escape')
  await page.goto('/?lang=en&day=7')
  await page.reload()
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 1440, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark' })
  for (const [lang, label, close] of [
    ['zh', '继续阅读 · 1月18日 · #85', '关闭'],
    ['ja', '続きから読む · 1月18日 · #85', '閉じる'],
    ['en', 'Resume · Jan 18 · #85', 'Close'],
  ] as const) {
    await page.locator('.kg-locale select').selectOption(lang)
    await expect(page.locator('.kg-resume')).toContainText(label)
    await checkWidth(page)
    await page.locator('.search-toggle').click()
    await page.locator('input[type=search]').fill('＃８５')
    await expect(page.locator('.kg-search-filters button')).toHaveCount(5)
    expect(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const dismiss = page.locator('dialog').getByRole('button', { name: close, exact: true })
    await expect(dismiss).toHaveText(close)
    await dismiss.click()
    await expect(page.locator('dialog')).toBeHidden()
  }
  await page.screenshot({ path: info.outputPath('resume.png') })
  await page.getByRole('button', { name: /Resume reading/ }).click()
  await expect(page.locator('h1')).toHaveText('January 18')
  await expect(menu.locator('h3 button')).toBeFocused()
  await expect(menu.locator('h3 button')).toBeInViewport()
  await checkWidth(page)
  await page.getByRole('button', { name: 'Clear pin' }).click()
  await page.reload()
  await expect(pin).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.kg-resume')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('key-guide.kanon.progress.v1'))).toBeNull()
})

test('search categories reset the active result and keep exact matches first', async ({ page }, info) => {
  await page.goto('/?lang=en')
  await page.locator('button[data-tab=guide]').click()
  await page.getByLabel('Show spoilers').check()
  await page.locator('button[data-tab=routes]').click()
  const progress = () => page.evaluate(() => localStorage.getItem('key-guide.kanon.progress.v1'))
  await expect.poll(progress).toBeTruthy()
  const before = await progress()
  await page.locator('.search-toggle').click()
  const input = page.getByRole('combobox', { name: 'Search' })
  const filters = page.getByRole('group', { name: 'Search categories' })
  const items = page.locator('.results [role=option]')
  await input.fill('Makoto')
  const close = page.locator('dialog').getByRole('button', { name: 'Close' })
  await expect(close).toHaveText('Close')
  await input.clear()
  await expect(close).toBeVisible()
  await expect(input).toBeFocused()
  await input.fill('Makoto')
  const counts = (await filters.locator('span').allTextContents()).map(Number)
  expect(counts[0]).toEqual(counts.slice(1).reduce((a, b) => a + b))
  await input.press('ArrowUp')
  for (const i of [2, 3, 4, 1]) {
    expect(counts[i]).toBeGreaterThan(0)
    await filters.locator('button').nth(i).press('Space')
    await expect(input).toBeFocused()
    await expect(input).toHaveAttribute('aria-activedescendant', 'hit-0')
    await expect(items).toHaveCount(counts[i]!)
  }
  for (const term of ['要不要我送你到楼门口', 'take you to the school entrance', '昇降口までなら']) {
    await input.fill(term)
    await expect(items.first().locator('mark')).toBeVisible()
  }
  await input.fill('＃８５')
  await expect(items.first()).toContainText('#85  A breakfast daydream', { useInnerText: false })
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 1440, height: 800 })
  await checkWidth(page)
  expect(await filters.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('filters.png') })
  await input.press('ArrowDown')
  await input.press('ArrowUp')
  await input.press('Enter')
  await expect(page.locator('.kg-sheet h3')).toContainText('#85')
  await page.keyboard.press('Escape')
  await page.locator('.search-toggle').click()
  await expect(filters.locator('button').first()).toHaveAttribute('aria-pressed', 'true')
  await filters.getByRole('button', { name: /Guide/ }).click()
  await input.fill('Save point')
  await items.filter({ hasText: /January 11 · #31/ }).click()
  await expect(page.locator('.kg-sheet h3')).toContainText('#31')
  expect(await progress()).toBe(before)
})

test('search wraps, gives feedback and opens the keyboard selection without recording', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('.search-toggle').click()
  const input = page.locator('input[type=search]')
  const results = page.locator('.results')
  await expect(page.locator('dialog [role=status]')).toContainText('Current chapter')
  expect(await results.locator('button').count()).toBeLessThan(30)
  await input.fill('15 points')
  await expect(results.getByRole('option').filter({ hasText: /Condition/ })).toHaveCount(1)
  await expect(results).not.toContainText('Not met')
  expect(await results.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true)
  await input.press('ArrowDown')
  await expect(input).toHaveAttribute('aria-activedescendant', 'hit-1')
  await input.press('ArrowUp')
  await expect(input).toHaveAttribute('aria-activedescendant', 'hit-0')
  await input.fill('definitely absent')
  await expect(page.locator('dialog [role=status]')).toContainText('0 results · Try')
  await input.fill('take you to the school entrance')
  await expect(results.getByRole('option').first()).toContainText('#12 ')
  await input.fill('Keep sleeping')
  await input.press('ArrowDown')
  await input.press('Enter')
  await expect(page.locator('dialog')).toBeHidden()
  await expect(page.locator('.kg-sheet h3')).toContainText('Keep sleeping')
  expect(await page.evaluate(() => localStorage.getItem('key-guide.kanon.progress.v1'))).toBeNull()
})

test('search opens introductory guidance and its roadmap links lead to the right menus', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('.search-toggle').click()
  const input = page.locator('input[type=search]')
  await input.fill('snow')
  await expect(page.locator('.results button').first()).toContainText(/\bsnow\b/i)
  await input.fill('sleepover')
  await expect(page.locator('.results')).toContainText('#59')
  await input.fill('17 points')
  await page.getByRole('option', { name: /Ayu’s two thresholds/ }).click()
  await expect(page.getByRole('heading', { name: 'Ayu’s two thresholds' })).toBeInViewport()
  await expect(page.locator('.roadmap .kg-chip')).toHaveCount(10)
  await page.locator('.roadmap a[href="#118"]').click()
  await expect(page.locator('.kg-sheet h3')).toContainText('#118')
})

test('Sayuri points to Mai’s January 26 menu and offers a goal', async ({ page }, info) => {
  await page.goto('/?lang=en&day=30')
  if (info.project.name === 'mobile') await page.locator('.pickers select').last().selectOption('sayuri')
  else await page.locator('[data-route=sayuri]').click()
  await expect(page.locator('.kg-rail [aria-current]')).toHaveCount(0)
  await expect(page.locator('.kg-map')).toBeHidden()
  await expect(page.locator('.entry')).toContainText('Mai · Unknown')
  await expect(page.locator('.entry')).toContainText('Set goal')
  await page.getByText('Open Jan 26 · #118').click()
  await expect(page.locator('h1')).toHaveText('January 26')
  await expect(page.locator('.kg-sheet h3')).toContainText('#118')
  await expect(page.locator('.kg-sheet .kg-plan')).toContainText('Save here')
  await expect(page.locator('.kg-sheet .kg-plan')).toContainText('Requires a Mai clear · Unknown')
})

async function visibleSelection(page: Page) {
  await expect
    .poll(() =>
      page.locator('.kg-node[data-inspected]').evaluate((el) => {
        const card = el.getBoundingClientRect()
        const view = el.closest('.kg-scroller')!.getBoundingClientRect()
        const sheet = document.querySelector('.kg-sheet')!.getBoundingClientRect()
        return (
          card.left >= view.left &&
          card.top >= view.top &&
          card.right <= view.right &&
          card.bottom <= view.bottom &&
          (card.right <= sheet.left || card.bottom <= sheet.top)
        )
      }),
    )
    .toBe(true)
}

test('search keeps the January 17 condition clear of the detail sheet', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('.search-toggle').click()
  await page.locator('input[type=search]').fill('15 points')
  await page
    .locator('.results')
    .getByRole('option', { name: /Condition/ })
    .click()
  await expect(page.locator('h1')).toHaveText('January 17')
  await expect(page.locator('.kg-sheet')).toContainText('Ayu points ≥ 15')
  await page.evaluate(() => document.fonts.ready)
  await visibleSelection(page)
})

test('details keep the selected card visible across history and trap mobile focus', async ({ page }, info) => {
  await page.goto('/?lang=en&day=18')
  const card = page.locator('.kg-node[data-kind="choice-menu"]').filter({ hasText: '#85 ' })
  await card.click()
  const sheet = page.locator('.kg-sheet')
  await expect(sheet).toBeVisible()
  await visibleSelection(page)
  await page.screenshot({ path: 'out/detail-' + info.project.name + '.png' })
  await sheet.locator('.kg-link').first().click()
  await visibleSelection(page)
  await sheet.getByLabel('Back').click()
  await visibleSelection(page)
  if (info.project.name === 'mobile') {
    await expect(sheet).toHaveAttribute('aria-modal', 'true')
    for (const key of ['Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Tab', 'Tab']) {
      await page.keyboard.press(key)
      await expect(sheet.locator(':focus')).toHaveCount(1)
    }
    await sheet.locator('.expand').click()
    await expect(sheet.locator('.expand')).toContainText('Collapse')
    await sheet.locator('.locate').focus()
  }
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(card).toBeFocused()
})

test('mobile open and reset show a complete first-row menu and its answers', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  const view = page.locator('.kg-scroller')
  for (const day of [19, 20, 21, 24, 28, 30]) {
    await page.goto('/?lang=en&day=' + day)
    await expect(page.locator('h1')).toHaveText('January ' + day)
    await page.evaluate(() => document.fonts.ready)
    for (const action of ['open', 'reset']) {
      if (action === 'reset') {
        await view.evaluate((el) => el.scrollTo(0, 200))
        await view.press('0')
      }
      await expect
        .poll(
          () =>
            view.evaluate((el) => {
              const cards = [...el.querySelectorAll<HTMLElement>('.kg-node')]
              const top = Math.min(...cards.map((card) => card.getBoundingClientRect().top))
              const view = el.getBoundingClientRect()
              return cards.some((menu) => {
                if (menu.dataset.kind !== 'choice-menu' || menu.getBoundingClientRect().top !== top) return false
                const answers = cards.filter((card) => card.dataset.node!.startsWith(menu.dataset.node + '/'))
                return (
                  answers.length > 0 &&
                  [menu, ...answers].every((card) => {
                    const rect = card.getBoundingClientRect()
                    return (
                      rect.left >= view.left &&
                      rect.right <= view.right &&
                      rect.top >= view.top &&
                      rect.bottom <= view.bottom
                    )
                  })
                )
              })
            }),
          { message: 'January ' + day + ' on ' + action },
        )
        .toBe(true)
    }
  }
})

test('reset and keyboard zero return to the January 19 entry, with tools outside the scroll area', async ({
  page,
}, info) => {
  await page.goto('/?lang=en&day=19')
  const view = page.locator('.kg-scroller')
  await expect(view).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const left = () => view.evaluate((el) => el.scrollLeft)
  await expect.poll(left).toBeGreaterThan(0)
  const initial = await left()
  for (const key of [false, true]) {
    await view.press('-')
    await view.evaluate((el) => el.scrollTo(0, 200))
    if (key) await view.press('0')
    else await page.getByLabel('Reset view').click()
    await expect.poll(left).toBe(initial)
    await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBe(0)
  }
  if (info.project.name === 'mobile') await page.locator('.map-toggle').click()
  const map = page.locator('.kg-map')
  await expect(map).toBeVisible()
  await map.click({ position: { x: 10, y: 10 } })
  await expect.poll(left).toBeLessThan(initial)
  expect(
    await view.evaluate(
      (el) => el.getBoundingClientRect().bottom <= document.querySelector('.kg-toolbar')!.getBoundingClientRect().top,
    ),
  ).toBe(true)
})

test('the companion explains prerequisites, preserves plans and offers a precise rollback', async ({ page }) => {
  await page.goto('/?lang=en&route=sayuri')
  await page.locator('.entry').getByText('Set goal').click()
  await expect(page.locator('.goal')).toContainText('Preview if Mai’s good ending is cleared · 67')
  await expect(page.locator('.goal')).not.toContainText('Next ·')
  await page.getByRole('button', { name: 'Set Mai’s good ending as goal' }).click()
  await expect(page.locator('.goal select')).toHaveValue('seen288+385918')
  await page.locator('.goal select').selectOption('seen248+235764')
  const combinations = page.locator('.combinations')
  await combinations.locator('summary').click()
  await expect(combinations.locator('p')).toHaveCount(4)
  await page.locator('.bits select').last().selectOption('1')
  await expect(page.locator('.entry')).toContainText('On Jan 26, save before #118')
  await expect(page.locator('.entry')).not.toContainText('Clear Mai first')
  await page.locator('.bits select').last().selectOption('0')
  await expect(page.locator('.goal')).toContainText('Goal unavailable. Clear Mai first')
  await page.locator('.goal select').selectOption('event/unpacking-spill')
  await page.locator('[data-answer="0"]').click()
  await page.locator('[data-answer="0"]').click()
  await expect(page.locator('.goal')).toContainText('Change the answer at #2')
  await page
    .locator('.goal')
    .getByText(/Remove 1 pick/)
    .click()
  await expect(page.locator('.stats')).toContainText('Confirmed 1')
  await expect(page.locator('[data-answer="1"]')).toContainText('Required')
})

test('reading groups and point checks link back to their chart answers', async ({ page }) => {
  await page.goto('/?lang=en&day=17#read')
  const group = page.locator('.kg-reading article').filter({ has: page.locator('h3', { hasText: '15 points' }) })
  await group.locator('.kg-locate').click()
  const current = page.locator('.kg-node[aria-current]')
  await expect(current).toBeInViewport()
  await current.click()
  await expect(page.locator('.kg-sheet')).toContainText('Ayu points ≥ 15')
  await expect(page.locator('.kg-sheet')).toContainText('skipped after')
  await page
    .locator('.kg-skip-cause')
    .getByRole('button', { name: /#59\.2 · Will you look/ })
    .click()
  await expect(page.locator('.kg-sheet .score')).toHaveText('Ayu +2')
  await expect(page.locator('h1')).toHaveText('January 13')
  await page.locator('.kg-sheet').getByLabel('Back').click()
  await expect(page.locator('h1')).toHaveText('January 17')
})

test('the legend and save points lead into the same sheet history as upstream menu links', async ({ page }, info) => {
  await page.goto('/?lang=en#read')
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const dialog = page.locator('.kg-book-dialog')
  await expect(dialog).toContainText('Route badges')
  await expect(dialog.getByText('Ctrl+K')).toBeVisible()
  const specimen = dialog.locator('.kg-node[data-kind=choice-option]')
  await expect(specimen).toBeVisible()
  expect((await specimen.boundingBox())!.height).toBeLessThan(86)
  await checkWidth(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Save points' }).click()
  await expect(dialog.locator('.kg-checkpoint')).toHaveCount(10)
  await expect(dialog.locator('h3').first()).toHaveText('All-endings roadmap · 10 forks')
  await expect(dialog.locator('h4').first()).toHaveText('January 11 · #31')
  await checkWidth(page)
  await dialog.getByRole('button', { name: /Locate in chart · January 26 · #118/ }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText('January 26')
  const sheet = page.locator('.kg-sheet')
  await expect(sheet.locator('h3')).toContainText('#118')
  await expect(page.locator('.kg-node[data-inspected] [aria-label="Save point"]')).toBeInViewport()
  await expect(sheet.locator('.kg-skip-cause')).toContainText('Why might this be skipped?')
  await checkWidth(page)
  const ref = sheet.getByRole('button', { name: '#117 · Tracking the movement', exact: true })
  await ref.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'out/skip-' + info.project.name + '.png' })
  await ref.click()
  await expect(sheet.locator('h3')).toContainText('#117')
  await expect(page.locator('h1')).toHaveText('January 25')
  await sheet.getByLabel('Back').click()
  await expect(sheet.locator('h3')).toContainText('#118')
  await sheet.getByLabel('Forward').click()
  await expect(sheet.locator('h3')).toContainText('#117')
  if (info.project.name === 'desktop') {
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet.locator('h3')).toContainText('#117')
  }
})

test('reading and details share the guide spoiler setting', async ({ page }) => {
  await page.goto('/?lang=en#read')
  const outcome = 'Either way, Yuichi asks Nayuki for a favor.'
  const first = page.locator('.kg-reading article').first()
  await expect(first).toContainText('Five more minutes')
  await expect(first).not.toContainText(outcome)
  await first.locator('h3 button').click()
  await expect(page.locator('.kg-sheet')).not.toContainText(outcome)
  await page.keyboard.press('Escape')
  await page.locator('button[data-tab=guide]').click()
  await page.getByLabel('Show spoilers').check()
  await page.locator('button[data-tab=routes]').click()
  await expect(first).toContainText(outcome)
  await first.locator('h3 button').click()
  await expect(page.locator('.kg-sheet')).toContainText(outcome)
})

test('manual achievements persist separately from goals and chart location', async ({ page }, info) => {
  await page.goto('/?lang=ja#/en/achievements')
  const list = page.locator('.kg-achievements')
  await expect(list.locator('li')).toHaveCount(14)
  await expect(list).not.toContainText('Daily Life')
  const hidden = list.locator('li').nth(1)
  await expect(hidden.getByRole('checkbox')).toHaveCount(0)
  await hidden.getByRole('button', { name: /Reveal achievement/ }).click()
  await expect(hidden.getByRole('checkbox', { name: 'Daily Life' })).toBeVisible()
  await hidden.getByRole('button', { name: /Hide achievement/ }).click()
  const item = list.getByRole('checkbox').nth(1)
  await item.check()
  await page.reload()
  await expect(item).toBeChecked()
  await expect(page.getByRole('status')).toContainText('1 / 14')
  await page.getByLabel('Show spoilers').check()
  await expect(list.getByRole('button', { name: /Set as goal/ })).toHaveCount(11)
  await expect(list.getByRole('button', { name: /Locate in chart/ })).toHaveCount(11)
  await checkWidth(page)
  await page.screenshot({ path: 'out/achievements-' + info.project.name + '.png' })
  await list.getByRole('button', { name: /Set as goal · Daily Life/ }).click()
  await expect(page.locator('.goal select')).toHaveValue('seen259+8348')
  await expect(page.getByLabel('Show spoilers')).not.toBeChecked()
  await expect(page.locator('.goal')).not.toContainText('Daily Life')
  await page.getByLabel('Show spoilers').check()
  await expect(page.locator('.goal')).toContainText('Daily Life')
  await page.getByLabel('Hide spoilers').uncheck()
  await expect(page.locator('.goal')).not.toContainText('Daily Life')
  await page.goBack()
  await expect(item).toBeChecked()
  await item.uncheck()
  await page.getByLabel('Show spoilers').check()
  await list.getByRole('button', { name: /Locate in chart · A Goal/ }).click()
  await expect(page.locator('.kg-node[aria-current]')).toHaveAttribute('data-node', 'seen248+235764')
  await expect(page.locator('.kg-node[aria-current]')).toBeInViewport()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('key-guide.kanon.progress.v1')!))
  expect(saved).toMatchObject({ goal: 'seen259+8348', visits: [], achievements: [] })
})

for (const theme of ['light', 'dark']) {
  test(`localized articles keep the ${theme} theme and fit the viewport`, async ({ page }, info) => {
    if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/?lang=en')
    await expect(page.locator('h1')).toHaveText('January 7')
    await page.locator('.kg-controls button').click()
    await page.locator(`input[value=${theme}]`).check()
    await page.keyboard.press('Escape')
    for (const [route, selector, count] of [
      ['intro', 'section', 7],
      ['timeline', '.kg-timeline li .kg-citations a[href^="https://"]', 18],
      ['staff', '.kg-staff-group table', 6],
      ['buy', '.kg-comparison tbody tr', 4],
      ['about', '.kg-about-block', 3],
    ] as const) {
      await visit(page, route)
      for (const lang of ['zh', 'ja', 'en']) {
        await page.locator('.kg-locale select').selectOption(lang)
        await expect(page).toHaveURL(new RegExp(`#/${lang}/${route}$`))
        const article = page.locator('article.kg-editorial')
        await expect(article).toHaveAttribute('lang', lang)
        await expect(article.locator(selector)).toHaveCount(count)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await checkWidth(page)
        if (route === 'timeline') {
          await expect(article.locator(`a[href="#/${lang}/buy"]`)).toBeVisible()
          const date = article.locator('time[datetime="2024-06-19"]')
          await expect(date).toHaveText(lang === 'en' ? 'June 19, 2024' : '2024年6月19日')
        } else if (route === 'buy') {
          await expect(article.locator('.kg-editions [data-kind=store]')).toHaveCount(3)
          await expect(article.locator('.kg-comparison tbody tr').first().locator('td').nth(1)).toContainText('2.0.0')
        } else if (route === 'about') {
          await expect(article.locator('.kg-credits')).toContainText('MIT')
          await expect(article.locator('.kg-credits a')).toHaveAttribute(
            'href',
            'https://creativecommons.org/licenses/by-nc-sa/4.0/',
          )
          await expect(article.locator('.kg-template')).toContainText(`#/${lang}/about`)
        }
      }
    }
    await visit(page, 'guide')
    await expect(page.locator('h1')).toHaveText('January 7')
    await visit(page, 'achievements')
    await page.locator('.search-toggle').click()
    await page.locator('input[type=search]').fill('#85')
    await page.locator('.results button').first().click()
    await expect(page.locator('.kg-sheet h3')).toContainText('#85')
    await expect(page.locator('.kg-skip-cause')).toBeVisible()
  })
}

test('timeline filters, staff jumps, edition links and local verification evidence', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/#/en/timeline')
  const entries = page.locator('.kg-timeline li')
  for (const [name, count] of [
    ['All games', 12],
    ['Original PC', 5],
    ['Console', 6],
    ['Anime', 2],
    ['Music / Media', 4],
    ['Steam / Modern', 1],
  ] as const) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(entries).toHaveCount(count)
  }
  await expect(entries.getByRole('link')).toHaveAttribute('href', 'https://store.steampowered.com/app/2850310/Kanon/')
  await page.locator('.kg-locale select').selectOption('ja')
  await expect(entries).toHaveCount(1)
  await expect(page.locator('.kg-result-count')).toContainText('1件')
  await checkWidth(page)
  await page.locator('.kg-locale select').selectOption('en')
  await visit(page, 'staff')
  await page.getByRole('button', { name: 'Japanese game cast' }).press('Enter')
  const cast = page.getByRole('table', { name: 'Japanese game cast' })
  await expect(cast.locator('tbody th[scope=row]')).toHaveCount(12)
  await expect(cast.getByRole('row', { name: /Yuichi Aizawa/ })).toContainText('Tomokazu Sugita')
  await expect(page.getByRole('heading', { name: 'Japanese game cast' })).toBeFocused()
  await expect(page).toHaveURL(/#\/en\/staff$/)
  await checkWidth(page)
  await visit(page, 'buy')
  await expect(page.locator('[data-kind=manual]')).toHaveAttribute(
    'href',
    'https://store.steampowered.com/manual/2850310',
  )
  await expect(page.locator('.kg-editions section')).toHaveCount(2)
  const region = page.getByRole('region', { name: 'At a glance' })
  await expect(region.getByRole('columnheader')).toHaveCount(4)
  if (info.project.name === 'mobile') {
    await expect(region).toHaveAttribute('tabindex', '0')
    await region.press('ArrowRight')
    await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  }
  await page.locator('summary', { hasText: 'Earlier Windows editions' }).click()
  await expect(page.locator('[data-kind=official]')).toBeVisible()
  await checkWidth(page)
  await visit(page, 'about')
  await expect(page.getByRole('row', { name: /Audited theorems across both games/ })).toContainText('850')
  await expect(page.getByRole('button', { name: 'Copy correction template' })).toBeVisible()
  const evidence = page.locator('.kg-evidence a')
  await expect(evidence).toHaveCount(4)
  for (const [i, marker] of [
    'executableWitnesses',
    'Kanon offline assessment',
    'Reproduce the baseline',
    'MIT License',
  ].entries()) {
    const response = await page.request.get((await evidence.nth(i).getAttribute('href')) as string)
    expect(await response.text()).toContain(marker)
  }
  await checkWidth(page)
})

for (const fork of [
  { number: 31, id: 'seen110+173686', closes: ['Shiori', 'Mai, Sayuri'], blocked: 1 },
  { number: 118, id: 'seen248+107036', closes: ['Mai', 'Sayuri'], blocked: 0 },
]) {
  test(`#${fork.number} distinguishes route splits from losing the Mai goal`, async ({ page }, info) => {
    if (info.project.name === 'desktop') await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/?lang=en#' + fork.number)
    await page.locator('.locate').click()
    const arms = page.locator(`[data-node^="${fork.id}/"]`)
    const wires = page.locator(`.kg-wires [data-from="${fork.id}"], .kg-wires [data-from^="${fork.id}/"]`)
    await expect(arms).toHaveCount(2)
    await expect(wires).toHaveCount(4)
    await expect(wires.and(page.locator('[stroke-dasharray]'))).toHaveCount(0)
    for (const arm of await arms.all()) {
      await expect(arm).toHaveAccessibleName(/Route split.*Show spoilers to compare routes/)
      await expect(arm).not.toHaveAccessibleName(/Trap|Mai|Shiori|Sayuri/)
      await expect(arm.locator('[data-badge=route]')).toBeInViewport({ ratio: 1 })
    }
    await page.getByLabel('Show spoilers').check()
    await expect(arms.locator('[data-badge=route]')).toHaveText(fork.closes.map((name) => 'Closes ' + name))
    await expect(arms.locator('[data-badge=trap]')).toHaveCount(0)
    await page.locator('button[data-tab=guide]').click()
    await page.locator('.goal select').selectOption('seen288+385918')
    await page.locator('button[data-tab=routes]').click()
    await expect(arms.nth(fork.blocked)).toHaveAttribute('data-path', 'trap')
    await expect(arms.nth(fork.blocked).locator('[data-badge=trap]')).toHaveText('Trap')
    await expect(arms.nth(1 - fork.blocked)).not.toHaveAttribute('data-path', 'trap')
    await expect(wires.and(page.locator('[stroke-dasharray]'))).toHaveCount(2)
    await page.getByLabel('Hide spoilers').uncheck()
    await expect(arms.nth(fork.blocked)).toHaveAccessibleName(/Trap/)
    await expect(arms.nth(fork.blocked)).toHaveAccessibleName(/Route split/)
    await expect(arms.nth(1 - fork.blocked)).not.toHaveAccessibleName(/Trap|Mai|Shiori|Sayuri/)
    if (fork.number === 31) {
      const tip = wires.and(page.locator('[data-to="seen110+206122"][marker-end]'))
      await expect(tip).toHaveCount(1)
      await expect(tip).not.toHaveAttribute('stroke-dasharray')
    }
  })
}

test('the January 26 inspector leaves room for #118 in each script', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop')
  for (const lang of ['zh', 'en', 'ja']) {
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.goto('/?day=26&lang=' + lang)
    await page.locator('.kg-guide-trigger').first().click()
    await page.locator('.kg-checkpoint').filter({ hasText: '#118' }).locator('.kg-chip').click()
    const card = page.locator('.kg-node[data-inspected]')
    await expect(card.locator('.kg-address .kg-number')).toHaveText('#118')
    await page.evaluate(() => document.fonts.ready)
    for (const width of [768, 760, 761, 820, 1024, 1120, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 1024 })
      await visibleSelection(page)
      await checkWidth(page)
      await expect(page.locator('.kg-sheet .kg-close')).toBeInViewport({ ratio: 1 })
      expect((await page.locator('.kg-scroller').boundingBox())!.width).toBeGreaterThanOrEqual(480)
      await expect
        .poll(() =>
          card.evaluate((el) => {
            const view = el.closest('.kg-scroller')!.getBoundingClientRect()
            const box = el.getBoundingClientRect()
            return Math.abs(box.x + box.width / 2 - view.x - view.width / 2)
          }),
        )
        .toBeLessThan(10)
      const box = (await card.boundingBox())!
      expect(box.width).toBe(224)
      expect(box.height).toBeLessThan(180)
      if (width === 768) await page.screenshot({ path: info.outputPath('inspector-' + lang + '.png') })
    }
  }
})

test('a short phone fits the first fork with tips, a pin and Map', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of ['zh', 'en', 'ja']) {
    await page.goto('/?lang=' + lang)
    await expect(page.locator('.first-run summary')).toBeVisible()
    await expect(page.locator('.chapter .town')).toHaveCount(1)
    await expect(page.locator('.town > path').first()).toHaveCSS('fill', 'rgb(216, 229, 244)')
    const menu = page.locator('[data-node="seen050+14070"]')
    await menu.click()
    await page.locator('.kg-sheet .kg-pin').click()
    await page.locator('.kg-sheet .kg-close').click()
    await expect(page.locator('.kg-resume')).toBeVisible()
    await page.locator('.map-toggle').click()
    await expect(page.locator('.kg-map')).toBeInViewport()
    await checkWidth(page)
    const view = page.locator('.kg-scroller')
    expect((await view.boundingBox())!.height).toBeGreaterThanOrEqual(280)
    await expect(view).toBeInViewport({ ratio: 1 })
    await expect(menu).toBeInViewport({ ratio: 1 })
    for (const answer of ['0', '1']) {
      await expect(page.locator('[data-node="seen050+14070/' + answer + '"]')).toBeInViewport({ ratio: 1 })
    }
    await page.screenshot({ path: info.outputPath('short-' + lang + '.png') })
    await page.locator('.kg-resume button').last().click()
  }
})

test('Locate repeats after panning and hands focus back from reading', async ({ page }) => {
  await page.goto('/?lang=en')
  const input = page.getByRole('combobox', { name: 'Search' })
  const view = page.locator('.kg-scroller')
  const current = page.locator('.kg-node[aria-current]')
  await expect(view).toBeVisible()
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Control+k')
    await input.fill('#31')
    await input.press('Enter')
    await page.locator('.locate').click()
    await expect(current).toBeFocused()
    await expect(current.locator('.kg-number')).toHaveText('#31')
    await expect(current).toBeInViewport({ ratio: 1 })
    await view.evaluate((el) => el.scrollBy(0, 500))
    await expect(current).not.toBeInViewport()
  }
  await page.locator('.modes button').last().click()
  const article = page.locator('.kg-reading article').nth(3)
  await article.locator('.kg-locate').click()
  await expect(current).toBeFocused()
  await expect(current).toBeInViewport({ ratio: 1 })
})

test('a short phone shows both next answers and Undo after the first tap', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/?lang=en')
  await page.locator('.first-run button').tap()
  await page.locator('[data-answer="0"]').tap()
  const heading = page.locator('.decision h3')
  await expect(heading).toContainText('#2')
  await expect(heading).toBeFocused()
  const undo = page.getByRole('button', { name: 'Undo' })
  for (const item of [undo, heading, page.locator('[data-answer="0"]'), page.locator('[data-answer="1"]')]) {
    await expect(item).toBeInViewport({ ratio: 1 })
  }
  await undo.tap()
  await expect(heading).toContainText('#1')
})

test('recording and undo focus the next decision and update the receipt', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('.first-run button').click()
  const answer = page.locator('[data-answer="0"]')
  await expect(answer).toContainText('Next')
  for (const [n, next] of [
    [1, 2],
    [2, 5],
  ] as const) {
    await answer.press('Enter')
    await expect(page.locator('.receipt')).toContainText('Recorded #' + n + '.1 · Next #' + next)
    await expect(page.locator('.decision h3')).toBeFocused()
    await expect(page.locator('.decision h3')).toContainText('#' + next)
    await page.keyboard.press('Tab')
    await expect(answer).toBeFocused()
  }
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.decision h3')).toBeFocused()
  await expect(page.locator('.decision h3')).toContainText('#2')
  await expect(page.locator('.receipt')).toContainText('Recorded #1.1 · Next #2')
  await page.locator('button[data-tab=routes]').click()
  await expect(page.locator('.kg-node [data-badge=visited]')).toHaveCount(2)
})

test('a failed progress write keeps focus without a false receipt', async ({ page }) => {
  await page.goto('/?lang=en')
  await page.locator('button[data-tab=guide]').click()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('Storage full')
    }
  })
  await page.locator('[data-answer="0"]').press('Enter')
  await expect(page.getByRole('alert')).toContainText('Local progress')
  await expect(page.locator('.receipt [role=status]')).toBeEmpty()
  await expect(page.locator('.decision h3')).toBeFocused()
})

test('zoom, map preference and the panned position survive a day round trip', async ({ page }, info) => {
  await page.goto('/?lang=en')
  const view = page.locator('.kg-scroller')
  const toggle = page.locator('.map-toggle')
  await toggle.click()
  const expanded = await toggle.getAttribute('aria-expanded')
  await view.press('+')
  await expect(page.locator('.kg-chart output')).toHaveText('125%')
  await view.evaluate((el) => el.scrollTo(0, 1057))
  await page.evaluate(() => new Promise(requestAnimationFrame))
  for (const day of [8, 7]) {
    if (info.project.name === 'mobile') await page.locator('.pickers select').first().selectOption(String(day))
    else
      await page
        .locator('.kg-rail button')
        .nth(day - 7)
        .click()
    await expect(page.locator('h1')).toHaveText('January ' + day)
    await expect(page.locator('.kg-chart output')).toHaveText('125%')
    await expect(toggle).toHaveAttribute('aria-expanded', expanded!)
  }
  await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBeCloseTo(1057, 0)
})

test('pin and unpin leave the reading line still, with spoilers in reach', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/?lang=en&day=11#read')
  const button = page.locator('.kg-reading .kg-options .kg-pin').nth(5)
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.evaluate(() => document.fonts.ready)
  const top = (await button.boundingBox())!.y
  for (const state of ['true', 'false']) {
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', state)
    if (state === 'true') {
      const resume = page.locator('.kg-resume button').first()
      await expect(resume).toHaveAccessibleName(/January 11.*#27\.2.*Send her home immediately.*Why Shiori is here/)
      await expect(resume.locator('strong')).toHaveText('Resume · Jan 11 · #27.2')
      await expect(resume.locator('strong')).toBeInViewport({ ratio: 1 })
      await expect(resume.locator('span')).toHaveText('Send her home immediately')
      await expect(resume.locator('span')).toHaveCSS('text-overflow', 'ellipsis')
      await checkWidth(page)
    }
    expect((await button.boundingBox())!.y).toBe(top)
  }
  await page.getByLabel('Show spoilers').check()
  await page.locator('.kg-reading h3 button').first().click()
  await page.locator('.kg-sheet').getByLabel('Hide spoilers').uncheck()
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Show spoilers')).not.toBeChecked()
  await page.keyboard.press('Control+k')
  const input = page.getByRole('combobox', { name: 'Search' })
  await input.fill('#31')
  await page.locator('.kg-search-filters button').filter({ hasText: 'Endings' }).click()
  await page.getByRole('button', { name: /Show all \d+/ }).click()
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute('aria-activedescendant', 'hit-0')
  await expect(page.locator('#hit-0')).toContainText('#31')
  await input.press('Enter')
  await expect(page.locator('.kg-sheet h3')).toContainText('#31')
  await page.keyboard.press('Escape')
  await expect(page.locator('.reader')).toBeVisible()
})
