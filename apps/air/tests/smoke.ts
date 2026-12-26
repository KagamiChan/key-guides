import { readFileSync } from 'node:fs'
import type { Bundle } from '@key-guides/compiler'
import { expect, test, type Page } from '@playwright/test'

const chapters: Bundle['chapters'] = JSON.parse(
  readFileSync(new URL('../out/publication/guidebook.json', import.meta.url), 'utf8'),
).chapters
const anchors = chapters.flatMap((ch) =>
  ch.sections.flatMap((id) => {
    const { cards } = JSON.parse(
      readFileSync(new URL('../out/publication/sections/' + id + '.json', import.meta.url), 'utf8'),
    )
    return Object.values(cards as Bundle['details']['anchors']).filter((card) => card.prompt)
  }),
)
async function visit(page: Page, path: string) {
  await page.goto(path)
  await page.locator('[data-hydrated=true]').waitFor({ state: 'attached' })
}
async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width, page.url()).toBeLessThanOrEqual(page.viewportSize()!.width)
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
  expect(
    (await page.consoleMessages())
      .filter((message) => message.type() === 'error' || /hydrat/i.test(message.text()))
      .map((m) => m.text()),
  ).toEqual([])
})

test('download and copy the same localized Markdown from Reading and About', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 750 })
  for (const [locale, title, theme] of [
    ['zh', 'Steam 版全流程攻略', 'light'],
    ['en', 'Steam walkthrough', 'dark'],
    ['ja', 'Steam 版 攻略ガイド', 'dark'],
  ] as const) {
    await page.emulateMedia({ colorScheme: theme })
    await visit(page, `/${locale}/guide/d18?view=reading`)
    const panel = page.locator('.markdown-export')
    await expect(panel.locator('button').first()).toBeHidden()
    await panel.locator('summary').click()
    const downloaded = page.waitForEvent('download')
    await panel.getByRole('button', { name: /\.md/ }).click()
    const file = await downloaded
    expect(file.suggestedFilename()).toBe(`AIR-Steam-${locale}.md`)
    const md = readFileSync(await file.path(), 'utf8')
    expect(md.startsWith(`# AIR · ${title}\n`)).toBe(true)
    await fits(page)
    await visit(page, `/${locale}/about`)
    await panel.locator('summary').click()
    await page
      .locator('.kg-evidence')
      .getByRole('button', { name: /Markdown/ })
      .click()
    await expect(panel.locator('[aria-live]')).not.toBeEmpty()
    expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')).toBe(md)
    await fits(page)
  }
})

test('reading pins follow individual answers across tabs and chapters without editing a run', async ({
  page,
  context,
}, info) => {
  await visit(page, '/en/guide/d18?view=reading')
  const other = await context.newPage()
  await visit(other, '/en/guide/air?view=chart')
  await other.locator('.chart-host').waitFor()
  const first = page.locator('.kg-reading article').first()
  await first.locator('h3 + .kg-pin').click()
  await expect(other.locator('.kg-resume')).toContainText('#7')
  const progress = () => page.evaluate(() => localStorage.getItem('key-guide.air.progress.v1'))
  expect(await progress()).toBeNull()
  await visit(other, '/en/guide/air?view=guide')
  await other.locator('.answer').first().click()
  await expect(other.locator('.checkpoint')).toContainText('Recorded 1')
  const before = await progress()
  expect(before).toBeTruthy()
  const answer = first.locator('li .kg-link').last()
  await answer.click()
  await page.locator('.kg-sheet .kg-pin').click()
  await page.keyboard.press('Escape')
  await expect(first.locator('li .kg-pin').last()).toHaveAttribute('aria-pressed', 'true')
  await visit(page, '/en/guide/air?view=chart')
  await page.reload()
  await page.locator('[data-hydrated=true]').waitFor({ state: 'attached' })
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 1440, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark' })
  for (const [lang, label] of [
    ['zh', '继续阅读'],
    ['ja', '続きから読む'],
    ['en', 'Resume reading'],
  ] as const) {
    await page.locator('.kg-locale select').selectOption(lang)
    await expect(page.locator('.kg-resume')).toContainText(label)
    await fits(page)
    await page.locator('.find').click()
    await page.getByRole('searchbox').fill('＃７')
    await expect(page.locator('.kg-search-filters button')).toHaveCount(5)
    expect(await page.locator('.kg-search').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.locator('.kg-search')).toHaveCount(0)
  }
  const resume = page.getByRole('button', { name: /Resume reading/ })
  await page.screenshot({ path: info.outputPath('resume.png') })
  await resume.click()
  await expect(page).toHaveURL(/guide\/d18\?view=reading&node=/)
  await expect(answer).toBeFocused()
  await expect(answer).toBeInViewport()
  await fits(page)
  await resume.click()
  await expect(answer).toBeFocused()
  await page.locator('.logo').click()
  await page.locator('.front .resume').click()
  await expect(answer).toBeFocused()
  if (info.project.name === 'mobile') {
    const folio = (await page.locator('.folio').boundingBox())!
    expect((await answer.boundingBox())!.y).toBeGreaterThan(folio.y + folio.height)
  }
  await visit(other, '/en/guide/air?view=reading')
  await other.getByRole('button', { name: 'Clear pin' }).click()
  await expect(page.locator('.kg-resume')).toHaveCount(0)
  await page.reload()
  await expect(first.locator('li .kg-pin').last()).toHaveAttribute('aria-pressed', 'false')
  expect(await progress()).toBe(before)
  await other.close()
})

test('search categories count ranked matches and preserve keyboard navigation', async ({ page }, info) => {
  await visit(page, '/en/guide/d18?view=reading')
  await page.locator('.tools .spoilers').click()
  const progress = () => page.evaluate(() => localStorage.getItem('key-guide.air.progress.v1'))
  const before = await progress()
  await page.locator('.find').click()
  const input = page.getByRole('searchbox')
  const filters = page.getByRole('group', { name: 'Search categories' })
  const items = page.locator('.kg-search li')
  await filters.getByRole('button', { name: /Events/ }).click()
  await expect(items).toHaveCount(0)
  await page.getByRole('button', { name: 'Show all 4' }).click()
  await expect(input).toBeFocused()
  await expect(items).toHaveCount(4)
  await input.fill('Misuzu')
  const counts = (await filters.locator('span').allTextContents()).map(Number)
  expect(counts[0]).toEqual(counts.slice(1).reduce((a, b) => a + b))
  for (const i of [2, 3, 4, 1]) {
    expect(counts[i]).toBeGreaterThan(0)
    await filters.locator('button').nth(i).press('Enter')
    await expect(input).toBeFocused()
    await expect(items).toHaveCount(counts[i]!)
  }
  await input.fill('なぁ...ほな')
  await expect(items.locator('mark')).toHaveText('なぁ…ほな')
  await input.fill('＃７')
  await expect(filters.getByRole('button', { name: /Menus/ })).toContainText('1')
  await expect(items.first()).toContainText('#7 ·')
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 1440, height: 800 })
  await fits(page)
  expect(await filters.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('filters.png') })
  await input.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('.kg-sheet h3')).toContainText('#7 ·')
  await page.keyboard.press('Escape')
  await page.locator('.find').click()
  await expect(filters.locator('button').first()).toHaveAttribute('aria-pressed', 'true')
  await filters.getByRole('button', { name: /Guide/ }).click()
  await input.fill('Bandana and map')
  await input.press('Enter')
  await expect(page.locator('.recipes h2').filter({ hasText: 'Bandana and map' })).toBeInViewport()
  expect(await progress()).toBe(before)
})

test('DREAM common ending uses the route overview and the right terminal', async ({ page }) => {
  await visit(page, '/en/guide/end?view=reading')
  const reading = page.locator('.kg-reading')
  await expect(reading).toContainText('DREAM · Common Route ending')
  await expect(reading).not.toContainText('Ryuya')
  await expect(reading).not.toContainText('No choices')
  await page.locator('.tools .spoilers').click()
  await expect(reading).toContainText('If the station was missing on the 23rd')
  await expect(reading).toContainText('Re-Departure')
})

test('keyboard search shows matched prompts and opens a Japanese answer in English without logging', async ({
  page,
}) => {
  await visit(page, '/en/guide/d18?view=guide')
  const goal = page.locator('.settings select').first()
  await goal.focus()
  await page.keyboard.press('Control+k')
  const input = page.getByRole('searchbox')
  await input.fill('Misuzu')
  for (const title of ['Haruko offers sushi', 'Stay there', 'Leave the room']) {
    const hit = page.locator('.kg-search li').filter({ hasText: title }).first()
    await expect(hit).toContainText('Matched route')
    await expect(hit).not.toContainText('Misuzu')
  }
  await input.fill('Does this phone work')
  await expect(page.locator('.kg-search mark')).toHaveText('Does this phone work')
  await expect(page.locator('.kg-search li')).not.toContainText('Matched route')
  await expect(page.locator('.kg-search li')).toContainText('❝Does this phone work?❞')
  await input.fill('なぁ...ほな')
  await expect(page.locator('.kg-search mark')).toHaveText('なぁ…ほな')
  await input.fill('那我就用嘴')
  await expect(page.locator('.kg-search mark')).toHaveText('那我就用嘴')
  await page.keyboard.press('Escape')
  await expect(goal).toBeFocused()
  await page.keyboard.press('Control+k')
  await input.fill('別の手を考える')
  await expect(input).toHaveAttribute('aria-activedescendant', 'hit-0')
  await expect(page.locator('.kg-search li button').first()).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.locator('.kg-sheet h3')).toContainText('Try something else')
  await page.keyboard.press('Escape')
  await expect(page.locator('.checkpoint')).toContainText('Recorded 0')
  await page.locator('.find').click()
  await input.fill('Do it')
  await page.keyboard.press('ArrowUp')
  await expect(input).toBeFocused()
  await expect(page.locator('.kg-search li button').last()).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute('aria-activedescendant', 'hit-0')
  await expect(page.locator('.kg-search li button').first()).toHaveAttribute('aria-selected', 'true')
})

for (const [index, lang] of ['zh', 'en', 'ja'].entries()) {
  test(`search highlights every reviewed ${lang} prompt with its original punctuation`, async ({ page }) => {
    const prompts = anchors.map((anchor) => anchor.prompt[index]).filter((p) => p != null)
    expect(prompts).toHaveLength(83)
    await visit(page, '/' + lang + '/')
    await page.locator('.find').click()
    const input = page.getByRole('searchbox')
    const mark = page.locator('.kg-search li').first().locator('mark')
    for (const prompt of prompts) {
      await input.fill(prompt)
      await expect(mark).toHaveText(prompt)
      await expect(mark).toBeVisible()
    }
  })
}

test('unfinished goals filter and replan without altering existing progress or revealing titles', async ({ page }) => {
  await visit(page, '/en/guide/d18?view=progress')
  const settings = page.locator('.settings')
  await settings.locator('select').first().selectOption('seen444+22870')
  if (!(await settings.locator('input').isVisible())) await settings.locator('summary').click()
  await settings.locator('input').check()
  const list = page.locator('.unfinished li')
  await expect(list).toHaveCount(57)
  await page.locator('.goal-filters select').first().selectOption('AIR')
  await page.getByLabel('Goal type').selectOption('ending')
  await expect(list).toHaveCount(3)
  await expect(page.locator('.unfinished')).not.toContainText('Departure')
  await page.getByLabel('Goal type').selectOption('event')
  await expect(list.first()).toContainText('AIR')
  await list.first().getByRole('button').click()
  await expect(page).toHaveURL(/guide\/air\?view=guide$/)
  await expect(settings.locator('select').first()).toHaveValue(/^event\//)
  await page.getByRole('link', { name: 'My progress' }).click()
  await expect(page.getByText(/Goals reached · 1 \/ 58/)).toBeVisible()
})

test('a phone can jump by date, follow a branch and return to #81', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await visit(page, '/en/guide/d18?view=chart')
  await page.getByLabel('Jump to menu').selectOption('seen230+145892')
  await page.getByRole('button', { name: 'View fork #81' }).click()
  const answers = page.locator('.fork-links button')
  await expect(answers).toHaveCount(3)
  await expect(answers.nth(1)).toContainText('2. Do it')
  const next = page.locator('.fork-links a')
  await expect(next).toHaveText(/#92/)
  await next.click()
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('data-node', 'seen240+20706')
  await page.getByRole('link', { name: /Back #81/ }).click()
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('data-node', 'seen230+145892')
  await fits(page)
})

test('the last save point signals outcomes below the fold without moving the toggle', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await visit(page, '/en/guide/d18?view=chart')
  await page.getByRole('button', { name: 'Save points' }).click()
  const last = page.locator('.kg-checkpoint').last()
  const toggle = last.locator('button[aria-expanded]')
  const cue = last.getByText('Outcomes below ↓')
  await toggle.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await page.evaluate(() => document.fonts.ready)
  const box = (await toggle.boundingBox())!
  const tap = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await tap()
  await expect(cue).toBeInViewport({ ratio: 1 })
  await expect(last.locator('h5')).not.toBeInViewport()
  expect(await toggle.boundingBox()).toEqual(box)
  await tap()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(cue).toHaveCount(0)
  expect(await toggle.boundingBox()).toEqual(box)
  await tap()
  await expect(cue).toBeVisible()
  await last.locator('ol').evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await expect(cue).toHaveCount(0)
})

test('the portrait tablet inspector keeps the entire #44 card above the sheet', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await visit(page, '/en/guide/d18?view=chart')
  await page.getByRole('button', { name: 'Save points' }).click()
  await page.getByRole('button', { name: /Locate in chart.*#44/ }).click()
  await expect(page.locator('.kg-sheet h3')).toContainText('#44')
  const card = page.locator('[aria-current=location]')
  await expect(card).toContainText('The alley by the bushes')
  await expect(card).toBeInViewport({ ratio: 1 })
  await expect
    .poll(async () => {
      const box = (await card.boundingBox())!
      return box.y + box.height - (await page.locator('.drawer').boundingBox())!.y
    })
    .toBeLessThanOrEqual(0)
})

test('save points, help, upstream references and spoiler notes', async ({ page }, info) => {
  await visit(page, '/en/guide/d18?view=chart')
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await expect(page.locator('.kg-legend')).toHaveCount(3)
  await fits(page)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.keyboard.press('Escape')
  const saves = page.getByRole('button', { name: 'Save points', exact: true })
  await saves.click()
  await expect(page.locator('.kg-checkpoint')).toHaveCount(15)
  await fits(page)
  await page.screenshot({ path: info.outputPath('saves.png') })
  const fork = page.locator('.kg-checkpoint').filter({ hasText: '#44' })
  await expect(fork).not.toContainText('The fork by the bushes')
  await fork.getByRole('button', { name: /Reveal outcomes/ }).click()
  await expect(fork).toContainText('The fork by the bushes')
  await expect(page.locator('.kg-checkpoint ol')).toHaveCount(1)
  await fork.getByRole('button', { name: /Locate in chart/ }).click()
  const sheet = page.locator('.kg-sheet')
  await expect(sheet.locator('h3')).toContainText('#44')
  await expect(page).toHaveURL(/guide\/air\?view=chart&node=seen203%2B72298$/i)
  await expect(sheet).not.toContainText('Clear Misuzu on the same run')
  await sheet.getByRole('button', { name: 'Why might this be skipped?' }).click()
  await expect(sheet.locator('.kg-skip-cause')).toContainText('the alley is missing')
  await expect(sheet.locator('.kg-skip-cause')).toContainText('#28.1')
  await sheet.locator('.kg-skip-cause').getByText('Ask for the story').click()
  await expect(sheet.locator('h3')).toContainText('Ask for the story')
  await sheet.getByLabel('Back', { exact: true }).click()
  await expect(sheet.locator('h3')).toContainText('#44')
  await sheet.getByLabel('Forward', { exact: true }).click()
  await expect(sheet.locator('h3')).toContainText('Ask for the story')
  await page.keyboard.press('Escape')
  const pinned = page.locator('[aria-current=location]')
  await expect(pinned).toBeInViewport()
  await expect(pinned.getByRole('img', { name: 'Save point' })).toBeVisible()
  await page.locator('.kg-scroller').evaluate((el) => (el.scrollTop = 0))
  await expect(pinned).not.toBeInViewport()
  await saves.click()
  await fork.getByRole('button', { name: /Locate in chart/ }).click()
  await expect(sheet.locator('h3')).toContainText('#44')
  await page.keyboard.press('Escape')
  await expect(pinned).toBeInViewport()
  await page.locator('[data-node="gate/seen203+1384/0"]').click()
  await sheet.getByRole('button', { name: 'Why might this be skipped?' }).click()
  await sheet.locator('.kg-skip-cause').getByText("Don't show them").click()
  await expect(sheet.locator('h3')).toContainText("Don't show them")
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Read chapter' }).click()
  const missing = page.getByText('Is there another missing choice on July 23 in AIR?')
  await expect(missing).toHaveCount(0)
  await page.locator('.tools .spoilers').click()
  await missing.click()
  await expect(page.getByText(/Neither history can reach it/)).toBeVisible()
  await page.locator('.tools .spoilers').click()
  await saves.click()
  await page.getByRole('button', { name: /Locate in chart.*#28/ }).click()
  await expect(sheet.locator('h3')).toContainText('#28')
  const outcome = 'If you didn’t refuse homework help, either answer keeps a Misuzu clear possible.'
  await expect(sheet).not.toContainText(outcome)
  await expect(sheet.getByText('Show spoilers to see outcomes and retry advice.')).toHaveCSS(
    'background-color',
    'rgb(238, 243, 247)',
  )
  await sheet.getByRole('button', { name: 'Show spoilers' }).click()
  await expect(sheet.locator('.spoilers')).toHaveText('Hide spoilers')
  await expect(sheet).toContainText(outcome)
  await expect(sheet.getByText(outcome)).toHaveCSS('background-color', 'rgb(230, 245, 236)')
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Read chapter' }).click()
  await expect(page.locator('.kg-reading')).toContainText(outcome)
  await page.locator('.tools .spoilers').click()
  await expect(page.locator('.kg-reading')).not.toContainText(outcome)
  await fits(page)
})

test('manual Steam achievements survive reload and navigate to the matching chapters', async ({ page }, info) => {
  await visit(page, '/en/achievements')
  const list = page.locator('.kg-achievements')
  const reveal = page.locator('.kg-progress input')
  await expect(list.locator('li')).toHaveCount(15)
  await expect(list).not.toContainText('Re-Departure')
  await reveal.check()
  const check = list.locator('input').nth(1)
  await check.check()
  await expect(page.getByRole('status')).toContainText('1 / 15')
  await page.reload()
  await expect(page.getByRole('status')).toContainText('1 / 15')
  await reveal.check()
  await expect(check).toBeChecked()
  await expect(list.getByRole('button', { name: /Set as goal/ })).toHaveCount(12)
  await expect(list.getByRole('button', { name: /Locate in chart/ })).toHaveCount(10)
  await expect(list.getByRole('button', { name: /Open chapter/ })).toHaveCount(2)
  await fits(page)
  await page.screenshot({ path: info.outputPath('achievements.png') })
  await list.getByRole('button', { name: 'Set as goal · Departure', exact: true }).click()
  await expect(page).toHaveURL(/guide\/air\?view=guide$/)
  const badge = page.locator('.settings .notice')
  await expect(badge).not.toContainText('Departure')
  await page.locator('.tools .spoilers').click()
  await expect(badge).toHaveText('Steam · Departure')
  await page.locator('.tools .spoilers').click()
  await expect(badge).toContainText('Steam · Ending')
  await expect(badge).not.toContainText('Departure')
  await expect(page.locator('.editor select').first()).toHaveValue('seen420+355798')
  await page.goBack()
  await reveal.check()
  await list.getByRole('button', { name: 'Locate in chart · Re-Departure' }).click()
  await expect(page.locator('.kg-sheet')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-node="seen444+22870"]')).toBeInViewport()
  await page.goBack()
  await reveal.check()
  await list.getByRole('button', { name: /Open chapter · First Sky/ }).click()
  await expect(page).toHaveURL(/guide\/extra\?view=reading&node=seen800%2B115280$/i)
  await expect(page.locator('.kg-sheet h3')).toContainText('First Sky')
})

test('masthead opens all guidebook pages and keeps the route across languages', async ({ page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 })
  await visit(page, '/en/')
  const locale = page.locator('.kg-locale select')
  for (const [route, selector, count] of [
    ['intro', 'section', 8],
    ['achievements', '.kg-achievements li', 15],
    ['timeline', 'time', 19],
    ['staff', '.kg-staff-group table', 6],
    ['buy', '.kg-editions section', 2],
    ['about', 'tr', 9],
  ] as const) {
    if (info.project.name === 'mobile') await page.locator('.menu-toggle').click()
    await page.locator(`.kg-mast a[href="/en/${route === 'intro' ? 'guide/intro' : route}"]:visible`).click()
    const heading = page.locator('.kg-editorial h1')
    await expect(page).toHaveURL(new RegExp('/en/' + (route === 'intro' ? 'guide/intro' : route) + '$'))
    const titles = new Set<string>()
    for (const lang of ['zh', 'ja', 'en']) {
      await locale.selectOption(lang)
      await expect(page.locator('.kg-editorial')).toHaveAttribute('lang', lang)
      await expect(page).toHaveURL(new RegExp('/' + lang + '/' + (route === 'intro' ? 'guide/intro' : route) + '$'))
      await expect(page.locator('.kg-editorial ' + selector)).toHaveCount(count)
      titles.add(await heading.innerText())
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme })
        await fits(page)
      }
      if (lang === 'ja' && ['timeline', 'staff', 'buy', 'about'].includes(route)) {
        await page.screenshot({ path: info.outputPath(route + '.png') })
      }
    }
    expect(titles.size).toBe(3)
  }
})

test('editorial pages and charts fit a narrow phone or half-width desktop', async ({ page }, info) => {
  test.slow()
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 720, height: 800 })
  const charts = chapters.filter((ch) => ch.id === 'DREAM' || ch.id === 'AIR').flatMap((ch) => ch.sections)
  for (const lang of ['en', 'zh', 'ja']) {
    for (const [route, selector] of Object.entries({
      intro: '.kg-editorial h1',
      achievements: '.kg-achievements',
      timeline: '.kg-timeline',
      staff: '.kg-staff-group',
      buy: '.kg-comparison',
      about: '.kg-template',
    })) {
      await visit(page, `/${lang}/${route === 'intro' ? 'guide/intro' : route}`)
      await expect(page.locator(selector).first()).toBeVisible()
      await fits(page)
    }
    for (const section of charts) {
      const route = `/${lang}/guide/${section}?view=chart`
      await visit(page, route)
      await expect(page.locator('.switch [aria-current=page]')).toHaveAttribute('href', route)
      await fits(page)
    }
    await page.locator('.kg-control').focus()
    await page.keyboard.press('Tab')
    const locale = page.locator('.kg-locale select')
    await expect(locale).toBeFocused()
    await expect(locale).toBeInViewport({ ratio: 1 })
  }
})

test('timeline citations, filters and the localized buying guide stay connected', async ({ page }) => {
  await visit(page, '/en/timeline')
  const entries = page.locator('.kg-timeline li')
  await expect(entries.locator('.kg-citations a[href^="https://"]')).toHaveCount(19)
  await expect(entries.first().locator('time')).toHaveText('September 8, 2000')
  await expect(entries.first().getByRole('link')).toHaveAttribute('href', 'https://key.visualarts.gr.jp/product/air/')
  const filters = page.getByRole('group', { name: 'Filter timeline' })
  for (const [name, count] of [
    ['All games', 11],
    ['Music / Media', 5],
    ['Steam / Modern', 1],
  ] as const) {
    await filters.getByRole('button', { name }).click()
    await expect(entries).toHaveCount(count)
    await expect(filters.getByRole('button', { pressed: true })).toHaveCount(1)
  }
  await expect(entries.getByRole('link')).toHaveAttribute('href', /app\/2983250/)
  await page.locator('.kg-locale select').selectOption('ja')
  await expect(page.locator('.kg-result-count')).toContainText('1件')
  await page.locator('.kg-editorial a[href="/ja/buy"]').click()
  await expect(page.locator('.kg-comparison')).toBeVisible()
})

test('staff jumps focus the cast table and distinguish screen roles', async ({ page }) => {
  await visit(page, '/en/staff')
  const jump = page.getByRole('button', { name: 'Japanese game cast' })
  await jump.press('Enter')
  await expect(page.getByRole('heading', { name: 'Japanese game cast' })).toBeFocused()
  await expect(page).toHaveURL(/\/en\/staff$/)
  const cast = page.getByRole('table', { name: 'Japanese game cast' })
  await expect(cast.getByRole('columnheader')).toHaveText(['Character', 'Voice'])
  await expect(cast.getByRole('rowheader')).toHaveCount(12)
  await expect(cast.getByRole('row', { name: /Yukito Kunisaki/ })).toContainText('Hikaru Midorikawa')
  await expect(page.getByRole('table', { name: 'Game creators' })).toContainText('Jun Maeda')
  await expect(page.getByRole('table', { name: 'Screen adaptations' })).toContainText('Daisuke Ono')
  await expect(page.getByRole('table', { name: 'Game songs' })).toContainText('Farewell song')
})

test('edition actions and the comparison keep scrolling inside the table', async ({ page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1366, height: 820 })
  await visit(page, '/en/buy')
  await expect(page.locator('[data-kind=store]')).toHaveCount(2)
  await expect(page.locator('[data-kind=manual]')).toHaveAccessibleName(/^Open manual · Steam HD/)
  await expect(page.locator('[data-kind=manual]')).toHaveAttribute('href', /\/manual\/2983250\//)
  await expect(page.getByRole('link', { name: /Nintendo eShop/ })).toHaveAttribute('href', /D70010000040701$/)
  if (info.project.name === 'desktop') {
    await page.evaluate(() => document.fonts.ready)
    const stores = page.locator('[data-kind=store]')
    const steam = (await stores.first().boundingBox())!
    expect((await stores.last().boundingBox())!.y).toBe(steam.y)
    expect((await page.locator('[data-kind=manual]').boundingBox())!.y).toBeGreaterThan(steam.y + steam.height)
  }
  const matrix = page.getByRole('region', { name: 'At a glance' })
  await expect(matrix.getByRole('columnheader')).toHaveText(['Feature', 'Steam', 'Nintendo Switch', 'Earlier editions'])
  await expect(
    matrix
      .getByRole('row', { name: /^Text / })
      .getByRole('cell')
      .nth(1),
  ).toContainText('2.0.1')
  if (info.project.name === 'mobile') {
    await expect(matrix).toHaveAttribute('tabindex', '0')
    await matrix.press('ArrowRight')
    await expect.poll(() => matrix.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  }
  await page.locator('.edition-notes summary').first().click()
  await expect(page.locator('.edition-notes [data-kind=official]').first()).toBeVisible()
  await page.getByText('How do I revisit a choice?').click()
  await expect(page.locator('.edition-notes')).toContainText('F2')
  await fits(page)
})

test('About links local evidence and licenses and copies only the correction template', async ({ page }) => {
  await page.addInitScript(() => {
    let copied = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(value: string) {
          copied = value
        },
        async readText() {
          return copied
        },
      },
    })
  })
  await visit(page, '/en/about')
  const article = page.locator('.kg-editorial')
  await expect(article.getByRole('row', { name: /both games/ })).toContainText('850')
  await expect(article.getByRole('link', { name: /CC BY-NC-SA/ })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  )
  const evidence = article.locator('.kg-evidence a')
  await expect(evidence).toHaveCount(4)
  for (const [i, content] of [
    '25389580',
    'AIR offline assessment',
    'Reproduce the baseline',
    'MIT License',
  ].entries()) {
    const response = await page.request.get((await evidence.nth(i).getAttribute('href'))!)
    expect(response.ok()).toBe(true)
    expect(await response.text()).toContain(content)
  }
  const template = article.locator('.kg-template')
  await expect(template).toContainText('25389580')
  await article.getByRole('button', { name: 'Copy correction template' }).click()
  await expect(article.getByRole('status')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await template.textContent())
  await page.locator('.kg-locale select').selectOption('zh')
  await expect(template).toContainText('zh')
  await expect(article.getByRole('status')).toBeEmpty()
})

test('Intro hides route recipes and the linear chapters link to the right checklist entries', async ({ page }) => {
  await visit(page, '/en/')
  await page.locator('.front').getByRole('link', { name: 'Intro' }).click()
  await expect(page.getByRole('link', { name: 'Open manual' })).toHaveAttribute('href', /\/manual\/2983250\//)
  const recipe = page.getByText(/choose “Help out” if the homework question/)
  await expect(recipe).toBeHidden()
  await page.locator('.recipes summary').click()
  await expect(recipe).toBeVisible()
  await page.getByRole('link', { name: /Start DREAM/ }).click()
  await expect(page).toHaveURL(/guide\/d18\?view=chart$/)
  for (const [section, index] of [
    ['summer', 10],
    ['extra', 12],
  ] as const) {
    await visit(page, '/en/guide/' + section + '?view=reading')
    const links = page.locator('.linear footer a')
    await expect(links).toHaveCount(section === 'summer' ? 3 : 2)
    await fits(page)
    const boxes = await links.evaluateAll((links) =>
      links.map((link) => {
        const { left, right, top, bottom, height } = link.getBoundingClientRect()
        return { left, right, top, bottom, height }
      }),
    )
    for (const [i, box] of boxes.entries()) {
      expect(box.height).toBeGreaterThanOrEqual(44)
      for (const prior of boxes.slice(0, i)) {
        expect(Math.max(box.left - prior.right, box.top - prior.bottom)).toBeGreaterThanOrEqual(8)
      }
    }
    await page.getByRole('link', { name: 'Steam · Achievements' }).click()
    await expect(page.locator('.kg-achievements li').nth(index).getByRole('button')).toBeFocused()
  }
})

test('two tabs preserve achievements, answers and spoiler preferences across reloads', async ({ page: a, context }) => {
  const b = await context.newPage()
  await visit(a, '/en/achievements')
  await visit(b, '/en/guide/air?view=guide')
  const story = a.locator('.kg-achievements li').nth(1)
  await story.getByRole('button', { name: /Reveal achievement/ }).click()
  await story.getByRole('checkbox').check()
  await expect(a.getByRole('status')).toContainText('1 / 15')
  await b.locator('.answer').first().click()
  await expect(b.locator('.checkpoint')).toContainText('Recorded 1')
  await Promise.all([a.reload(), b.reload()])
  await expect(a.getByRole('status')).toContainText('1 / 15')
  await expect(b.locator('.checkpoint')).toContainText('Recorded 1')

  await visit(a, '/en/guide/air?view=guide')
  for (const [i, index] of [0, 0, 1, 0].entries()) {
    await a.locator('.answer').nth(index).click()
    await expect(a.locator('.checkpoint')).toContainText('Recorded ' + (i + 2))
  }
  await expect(b.locator('.checkpoint')).toContainText('Recorded 5')
  await b.getByRole('button', { name: 'Show spoilers' }).click()
  await expect(a.locator('.spoilers')).toHaveText('Hide spoilers')
  await a.reload()
  await expect(a.locator('.checkpoint')).toContainText('Recorded 5')
  await a.getByRole('link', { name: 'My progress' }).click()
  await expect(a.locator('.log-row')).toHaveCount(5)
  await visit(b, '/en/achievements')
  await expect(b.getByRole('status')).toContainText('1 / 15')
  expect(await b.pageErrors()).toEqual([])
})

test('an explicit goal guides the chart and alley recommendations stop at eventDoneAt', async ({ page }) => {
  await visit(page, '/en/guide/air?view=guide')
  const goals = page.locator('.settings select').first()
  const advice = page.locator('.checkpoint .kg-plan')
  await goals.selectOption('seen420+355798')
  await expect(advice).toContainText('Same next answer for both histories')
  await page.locator('.history summary').click()
  await page.locator('.history select').selectOption('1')
  await page.getByRole('link', { name: 'Flowchart' }).click()
  await expect(page.locator('[data-node="seen163+9072/0"]')).toContainText('Required')
  await expect(page.locator('[data-node="seen203+130550/1"]')).toContainText('Trap')
  await expect(page.locator('path[data-to="seen203+130550/0"]')).toHaveAttribute('stroke', 'var(--plan-foreground)')
  await expect(page.locator('path[data-to="seen203+130550/1"]')).toHaveAttribute('stroke', 'var(--trap-foreground)')
  await page.getByRole('link', { name: 'My Guide' }).click()
  await goals.selectOption('event/alley')
  const steps = ['1.1', '2.1', '3.1', '5.2', '43.1', '44.2', '45.2']
  for (const [i, step] of steps.entries()) {
    await expect(advice).toContainText('#' + step)
    await expect(page.locator('.plans > details > summary')).toContainText('To the event · ' + (7 - i))
    await page
      .locator('.answer')
      .nth(Number(step.at(-1)) - 1)
      .click()
  }
  await expect(page.locator('.checkpoint')).toContainText('Event reached')
  await expect(page.locator('.checkpoint')).toContainText('Save before tonight’s choice.')
  await expect(page.locator('.checkpoint')).not.toContainText('#47.2')
  await page.locator('.tools .spoilers').click()
  await expect(page.locator('.checkpoint')).toContainText('Choose #47.1')
  await expect(page.locator('.checkpoint')).toContainText('paper scene')
  await expect(advice).toHaveCount(0)
  await expect(page.locator('.settings input')).not.toBeChecked()
  const suffix = page.locator('.continuation')
  await expect(suffix.locator('li').first()).toBeHidden()
  await suffix.locator('summary').click()
  await expect(suffix.locator('li').first()).toContainText('#47.2')
  await page.getByRole('link', { name: 'Flowchart' }).click()
  await expect(page.locator('[data-node="seen203+130550/1"]')).not.toHaveAttribute('data-path', 'plan')
})

test('Locate centers all three answers inside the scroller at 390px', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await visit(page, '/zh/guide/d18?view=chart')
  for (const [number, id] of [
    ['81', 'seen230+145892'],
    ['10', 'seen170+96962'],
  ] as const) {
    await page.locator('.find').click()
    await page.getByRole('searchbox').fill('#' + number)
    await page
      .locator('.kg-search li button')
      .filter({ hasText: '#' + number + ' ·' })
      .first()
      .click()
    await page.locator('.sheet-actions a').click()
    await expect(page.locator('[aria-current=location]')).toHaveAttribute('data-node', id)
    await fits(page)
    await page.screenshot({ path: info.outputPath('locate-' + number + '.png') })
    for (const index of [0, 1, 2]) {
      const answer = page.locator(`[data-node="${id}/${index}"] .kg-node-label`)
      await expect(answer).toContainText(index + 1 + '.')
      await expect
        .poll(() =>
          answer.evaluate((el) => {
            const rect = el.getBoundingClientRect()
            const scroller = el.closest('.kg-scroller')!
            const { left, top } = scroller.getBoundingClientRect()
            return (
              rect.left >= left &&
              rect.right <= left + scroller.clientWidth &&
              rect.top >= top &&
              rect.bottom <= top + scroller.clientHeight
            )
          }),
        )
        .toBe(true)
    }
    await expect(page.locator('.fork-links')).toHaveCount(0)
    await page.locator('.kg-scroller').focus()
    await page.keyboard.press('+')
    await expect(page.locator('.kg-chart output')).toHaveText('125%')
    await expect(page.locator('.fork-links')).toHaveCount(0)
    if (number === '10') {
      const toggle = page.locator('.fork-nav button')
      await toggle.click()
      await expect(page.locator('.fork-links button')).toHaveCount(3)
      await expect(page.locator('.fork-links a')).toHaveCount(2)
      await page.locator('.kg-scroller').focus()
      for (let step = 0; step < 3; step++) await page.keyboard.press('+')
      await expect(page.locator('.kg-chart output')).toHaveText('200%')
      await expect(page.locator('[aria-current=location]')).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.fork-links button')).toHaveCount(3)
      await toggle.click()
      await page.locator('.kg-scroller').focus()
    }
    await page.keyboard.press('0')
    await expect(page.locator('.kg-chart output')).toHaveText('100%')
    await expect(page.locator('.fork-links')).toHaveCount(0)
  }
})

test.describe('phone zoom', () => {
  test.use({ isMobile: true, hasTouch: true })
  test('repeated taps at the original #10 zoom controls never activate an answer', async ({ page }, info) => {
    const short = info.project.name === 'desktop'
    await page.setViewportSize(short ? { width: 360, height: 640 } : { width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: short ? 'dark' : 'light' })
    await visit(page, '/en/guide/d18?view=chart')
    await page.getByLabel('Jump to menu').selectOption('seen170+96962')
    const menu = page.locator('[aria-current=location]')
    await expect(menu).toContainText('#10')
    await expect(menu).toBeInViewport({ ratio: 1 })
    await page.evaluate(() => document.fonts.ready)
    const dock = page.locator('.kg-chart .kg-toolbar')
    const original = await dock.boundingBox()
    for (const [name, levels] of [
      ['Zoom in', [125, 150, 175, 200]],
      ['Zoom out', [175, 150, 125, 100]],
    ] as const) {
      const button = page.getByRole('button', { name })
      await expect(button).toBeInViewport({ ratio: 1 })
      const box = (await button.boundingBox())!
      for (const level of levels) {
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
        await expect(dock.locator('output')).toHaveText(level + '%')
        await page.evaluate(
          () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
        )
        expect(await dock.boundingBox()).toEqual(original)
        expect(await button.boundingBox()).toEqual(box)
        await expect(page.locator('.fork-links, .kg-sheet')).toHaveCount(0)
        await expect(menu).toContainText('#10')
      }
    }
    await page.getByRole('button', { name: 'View fork #10' }).tap()
    await expect(page.locator('.fork-links button')).toHaveText(['1. Tell the truth', '2. Lie', '3. Start running'])
    const links = page.locator('.fork-links a')
    await expect(links).toHaveCount(2)
    await expect(links.first()).toContainText('#12')
    await links.first().tap()
    await expect(page.locator('.fork-links')).toHaveCount(0)
    await page.getByRole('link', { name: /Back #10/ }).tap()
    await expect(menu).toContainText('#10')
  })
})

test('AIR production walkthrough', async ({ page, context }, info) => {
  const mobile = info.project.name === 'mobile'
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /hydrat/i.test(m.text())) errors.push(m.text())
  })
  const shot = async (name: string) => {
    await fits(page)
    await page.screenshot({ path: info.outputPath(name + '.png') })
  }
  try {
    await visit(page, '/')
    const root = page.locator('html')
    const locale = page.locator('.kg-locale select')
    const theme = async (value: string) => {
      await page.locator('.kg-control').click()
      await page.locator(`[type=radio][value=${value}]`).check()
      await page.keyboard.press('Escape')
    }
    await expect(page.locator('.chapters a')).toHaveCount(4)
    await shot('home')
    const other = await context.newPage()
    await visit(other, '/')
    await other.locator('.kg-mast').waitFor()
    await theme('dark')
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark')
    await other.close()
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await page.route('**/*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
    await page.reload()
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('meta[name=theme-color]').first()).toHaveAttribute('content', '#061826')
    await page.unroute('**/*.js')
    await page.reload()
    await page.locator('[data-hydrated=true]').waitFor({ state: 'attached' })
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await locale.selectOption('ja')
    await expect(root).toHaveAttribute('lang', 'ja')
    await shot('night')
    await theme('light')
    await expect(root).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('meta[name=theme-color]').last()).toHaveAttribute('content', '#f6fcfd')
    await theme('system')
    await expect(root).not.toHaveAttribute('data-theme')
    await locale.selectOption('en')
    await expect(root).toHaveAttribute('lang', 'en')
    await shot('home-en')
    await page.locator('[data-chapter=DREAM]').click()
    const first = page.locator('.kg-node').first()
    await expect(first).toBeInViewport()
    await shot('dream')
    await expect(page.locator('.map-toggle')).toContainText('In view · July 18')
    await page.locator('.map-toggle').click()
    const index = page.locator('.date-index')
    await index.getByText('July 19', { exact: true }).click()
    await expect(page.locator('.map-toggle')).toContainText('In view · July 19')
    await page.locator('.map-toggle').click()
    await index.getByText('July 18', { exact: true }).click()
    await page.getByRole('button', { name: 'Reset view' }).click()
    await expect(first).toBeInViewport()
    await first.focus()
    await page.keyboard.press('Enter')
    const sheet = page.locator('.kg-sheet')
    await expect(sheet).toBeVisible()
    await sheet.locator('.kg-options button').first().click()
    await expect(sheet.locator('.kg-eyebrow')).toContainText('Choice option')
    await expect(page.locator('[data-inspected]')).toHaveAttribute('data-kind', 'choice-option')
    await sheet.getByLabel('Back', { exact: true }).click()
    await expect(sheet.locator('.kg-options')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await page.locator('.find').click()
    const search = page.locator('input[type=search]')
    await expect(page.locator('.kg-search li a')).toHaveCount(4)
    await expect(page.locator('.kg-search [role=status]')).toContainText('#81.2')
    await search.fill('   ')
    await expect(page.locator('.kg-search li button')).toHaveCount(0)
    await search.fill('#81.2')
    await page.locator('.kg-search li button').click()
    await page.getByRole('link', { name: 'Locate' }).click()
    await expect(page.locator('[data-node="seen230+145892/1"]')).toBeInViewport()
    await page.locator('.kg-scroller').focus()
    await page.keyboard.press('+')
    await expect(page.locator('.kg-chart output')).toHaveText('125%')
    await page.keyboard.press('0')
    await expect(page.locator('[data-node="seen230+145892/1"]')).toBeInViewport()
    await page.getByRole('link', { name: 'Read chapter' }).click()
    await expect(page.locator('.kg-reading article').first()).toBeVisible()
    await expect(page.locator('.kg-reading-notice')).toHaveCount(1)
    await expect(page.locator('.kg-reading .kg-locate').first()).toBeVisible()
    const chapter = async (n: number) => {
      if (mobile) await page.getByLabel('Chapters', { exact: true }).selectOption({ index: n })
      else await page.locator('.ribbons a').nth(n).click()
    }
    await chapter(1)
    await expect(page.locator('.kg-reading')).toContainText('No choices')
    await chapter(2)
    await page.locator('.history summary').click()
    const history = page.locator('.history select')
    const gate = 'gate/seen203+1384/0'
    const condition = page.locator(`[data-node="${gate}"]`)
    const wires = page.locator(`.kg-wires path[data-from="${gate}"]`)
    await expect(wires).toHaveCount(2)
    for (const value of ['0', '1', 'unknown']) {
      await history.selectOption(value)
      await expect(history).toHaveValue(value)
      await expect(condition).not.toContainText('Visited')
      if (value === '0') {
        await condition.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
        await shot('history')
      }
      for (const arm of ['no', 'yes']) {
        const active = value === (arm === 'yes' ? '1' : '0')
        const stroke = active ? 'var(--focus-ring)' : 'var(--chart-edge)'
        const branch = gate + '/' + arm
        await expect(wires.and(page.locator(`[data-to="${branch}"]`))).toHaveAttribute('stroke', stroke)
        await expect(page.locator(`.kg-wires path[data-from="${branch}"]`)).toHaveAttribute('stroke', stroke)
        if (active) await expect(condition).toContainText(arm === 'yes' ? '#44' : '#47')
      }
    }
    await chapter(3)
    await expect(page.locator('.kg-reading')).toContainText('First Sky (Hatsuzora)')
    await page.locator('.find').click()
    for (const alias of ['SUMMER', 'First Sky', '初空', 'Hatsuzora']) {
      await search.fill(alias)
      await expect(page.locator('.kg-search li').first().locator('a')).toHaveAttribute(
        'href',
        alias === 'SUMMER' ? '/en/guide/summer?view=reading' : '/en/guide/extra?view=reading',
      )
    }
    await page.locator('.kg-search li button').first().click()
    await expect(sheet).toBeVisible()
    await sheet.getByLabel('Close').click()
    await chapter(2)
    await page.getByRole('link', { name: 'My Guide' }).click()
    await expect(page.locator('.checkpoint .kg-plan')).toHaveCount(0)
    await expect(page.locator('.answer').first()).toBeInViewport()
    const goals = page.locator('.settings select').first()
    await expect(goals).toHaveValue('')
    await expect(goals.locator('optgroup option')).toHaveCount(58)
    await goals.selectOption('event/alley')
    await expect(page.locator('.checkpoint')).toContainText('Conditional preview')
    await expect(page.locator('.checkpoint')).toContainText('heard Haruko')
    await expect(page.locator('.checkpoint .kg-plan')).toHaveCount(0)
    await expect(page.locator('.plans > details[open] > summary')).toContainText('Assuming · July 19 · Listened')
    await expect(page.locator('.plans .steps li')).toHaveCount(7)
    await expect(page.locator('.plans .steps li').first()).toBeVisible()
    await expect(page.locator('.plans')).toContainText('Unavailable')
    await page.locator('.history summary').click()
    await history.selectOption('0')
    await expect(page.locator('.checkpoint')).toContainText('#27.2 and #28.1')
    await expect(page.locator('.steps')).toHaveCount(0)
    await history.selectOption('1')
    await goals.selectOption('seen420+355798')
    await expect(page.locator('.steps li')).toHaveCount(12)
    await page.locator('.spoilers').click()
    await shot('guide')
    if (mobile) await page.locator('.settings summary').click()
    await page.locator('.settings input').check()
    await page.locator('.answer').nth(1).click()
    await expect(page.locator('.kg-return')).toBeVisible()
    await page.reload()
    if (mobile) await page.locator('.settings summary').click()
    await expect(history).toHaveValue('1')
    await expect(goals).toHaveValue('seen420+355798')
    page.once('dialog', (dialog) => dialog.accept())
    await expect(page.locator('.kg-return .plain')).toHaveText('Remove · 1 answer')
    await expect(page.locator('.checkpoint .actions button')).toHaveCount(0)
    await page.locator('.kg-return .plain').click()
    await expect(page.locator('.answer')).toHaveCount(2)
    await expect(page.locator('.settings input')).toBeChecked()
    await locale.selectOption('zh')
    await expect(root).toHaveAttribute('lang', 'zh-CN')
    await page.reload()
    await expect(page.locator('.settings input')).toBeChecked()
  } finally {
    expect(errors).toEqual([])
  }
})

test('opening pairs fit without panning and spoiler reflow keeps #41 in place', async ({ page }, info) => {
  const viewport = page.locator('.kg-scroller')
  for (const section of ['air', 'd18']) {
    await visit(page, '/en/guide/' + section + '?view=chart')
    const menu = section === 'air' ? 'seen163+9072' : 'seen170+28458'
    await expect(page.locator('[aria-current=location]')).toHaveAttribute('data-node', menu)
    await page.evaluate(() => document.fonts.ready)
    for (const index of [0, 1]) {
      const answer = page.locator(`[data-node="${menu}/${index}"]`)
      await expect(answer).toBeInViewport({ ratio: 1 })
      if (info.project.name === 'mobile') await expect(answer).toHaveCSS('width', '154px')
    }
  }
  await viewport.focus()
  await page.keyboard.press('ArrowDown')
  const question = page.locator('[data-node="seen200+181794"]')
  await question.evaluate((el) => el.scrollIntoView({ block: 'start', inline: 'center' }))
  await expect(page.locator('.map-toggle')).toContainText('In view · July 20')
  const offset = () =>
    question.evaluate((el) => el.getBoundingClientRect().top - el.closest('.kg-scroller')!.getBoundingClientRect().top)
  const before = await offset()
  for (const state of ['true', 'false']) {
    const height = await viewport.evaluate((el) => el.scrollHeight)
    await page.locator('.spoilers').click()
    await expect(page.locator('.spoilers')).toHaveAttribute('aria-pressed', state)
    await expect.poll(() => viewport.evaluate((el) => el.scrollHeight)).not.toBe(height)
    await expect(question).toBeInViewport({ ratio: 1 })
    await expect.poll(async () => Math.abs((await offset()) - before)).toBeLessThan(2)
  }
})

test('events stay with their answers and source references are optional', async ({ page }, info) => {
  await visit(page, '/en/guide/d23?view=chart&node=seen230%2B196096')
  const menu = page.locator('[data-node="seen230+196096"]')
  await expect(menu).toBeInViewport()
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('.kg-wires [data-to^="event/"], .kg-wires [data-from^="event/"]')).toHaveCount(0)
  for (const [index, id] of ['solar-doll', 'alien-doll', 'teatime-doll'].entries()) {
    const answer = page.locator(`[data-node="seen230+196096/${index}"]`)
    const event = page.locator(`[data-node="event/${id}"]`)
    await expect
      .poll(async () => {
        const a = (await answer.boundingBox())!,
          e = (await event.boundingBox())!
        return e.x >= a.x && e.x + e.width <= a.x + a.width && Math.abs(e.y - a.y - a.height - 6) < 1
      })
      .toBe(true)
  }
  await page.screenshot({ path: info.outputPath('annotations.png') })
  await page.locator('.find').click()
  await page.getByRole('searchbox').fill('Playing hurt for a child')
  await page.locator('.kg-search li button').click()
  const sheet = page.locator('.kg-sheet')
  await expect(sheet.locator('code').first()).toBeHidden()
  await sheet.locator('.spoilers').click()
  await expect(sheet.locator('h3')).toContainText('Playing hurt for a child')
  await sheet.locator('.spoilers').click()
  await expect(sheet.locator('.kg-detail')).not.toContainText('seen')
  await sheet.locator('summary').click()
  await expect(sheet.locator('details')).toContainText('seen163+179244:False')
  await expect(sheet.locator('details')).toContainText('seen170+112668/0')
  await sheet.locator('.kg-link').filter({ hasText: 'Triggering answer' }).click()
  await expect(sheet.locator('.kg-eyebrow')).toContainText('Choice option')
  await sheet.getByLabel('Back', { exact: true }).click()
  await page.getByRole('link', { name: 'Locate' }).click()
  await expect(page.locator('[data-node="event/pretend-pain"]')).toBeFocused()
  await expect(page.locator('[data-node="event/pretend-pain"]')).toBeInViewport()
  await page.getByRole('link', { name: 'Read chapter' }).click()
  await expect(page.locator('.kg-reading .kg-options').first()).toBeVisible()
  await expect(page.locator('.kg-reading article[data-kind=choice-option]')).toHaveCount(0)
  await page.locator('.kg-reading footer').getByText('July 19').click()
  await expect(page).toHaveURL(/guide\/d19\?view=reading$/)
  await page.locator('.kg-reading .kg-locate').first().click()
  await expect(page).toHaveURL(/guide\/d19\?view=chart&node=/)
  await visit(page, '/en/guide/d22?view=chart&node=gate%2Fseen210%2B187066%2F0')
  await page.locator('[data-node="gate/seen210+187066/0"]').click()
  await sheet.getByRole('button', { name: 'Why might this be skipped?' }).click()
  await expect(sheet.locator('.kg-skip-cause button')).toHaveCount(4)
  await sheet.locator('.kg-skip-cause button').first().click()
  await expect(sheet.locator('.kg-eyebrow')).toContainText('Choice option')
})

test('chapter grid, action clearance and Japanese navigation', async ({ page }, info) => {
  for (const lang of ['en', 'zh', 'ja']) {
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme })
      await visit(page, '/' + lang + '/')
      await expect(page.locator('html')).toHaveAttribute('lang', lang === 'zh' ? 'zh-CN' : lang)
      await page.locator('.front').waitFor()
      for (const width of info.project.name === 'mobile' ? [390, 320] : [1440, 768]) {
        await page.setViewportSize({ width, height: 844 })
        await fits(page)
        const clearance = await page.locator('.front').evaluate((el) => {
          const box = (s: string) => el.querySelector(s)!.getBoundingClientRect()
          const feather = box('.kg-quill')
          const gap = ['h1', 'h2', 'p', '.actions', 'nav'].map((selector) => {
            const range = document.createRange()
            range.selectNodeContents(el.querySelector(selector)!)
            const rect = range.getBoundingClientRect()
            return Math.max(feather.left - rect.right, rect.top - feather.bottom)
          })
          return {
            gap: Math.min(...gap),
            strip: box('.horizon').height,
            below: box('.paper').top - box('.horizon').bottom,
            above: box('.horizon').top - box('h2').bottom,
          }
        })
        expect(clearance.gap).toBeGreaterThanOrEqual(24)
        if (width <= 390) {
          expect(clearance.strip).toBeGreaterThanOrEqual(76)
          expect(clearance.strip).toBeLessThanOrEqual(92)
          expect(clearance.above).toBeGreaterThanOrEqual(0)
          expect(clearance.below).toBeGreaterThanOrEqual(0)
        }
      }
      await page.evaluate(() => document.fonts.ready)
      const quill = (await page.locator('.kg-quill').boundingBox())!
      const actions = (await page.locator('.front .actions').boundingBox())!
      expect(quill.y + quill.height).toBeLessThan(actions.y)
      const ribbons = page.locator('.chapters .kg-ribbon')
      expect((await ribbons.nth(2).boundingBox())!.height).toBe((await ribbons.nth(3).boundingBox())!.height)
    }
  }
  await page.locator('[data-chapter=AIR]').click()
  const chart = page.getByRole('link', { name: 'フローチャート' })
  await expect(chart).toBeInViewport({ ratio: 1 })
  await expect(chart).toHaveCSS('white-space', 'nowrap')
  await expect(page.locator('.tools .switch a').last()).toBeInViewport({ ratio: 1 })
})

test('bare URL respects the browser and explicit hashes win', async ({ browser, baseURL }) => {
  for (const locale of ['en-US', 'ja-JP', 'zh-CN']) {
    const page = await browser.newPage({ locale, baseURL })
    await visit(page, '/')
    await expect(page.locator('.kg-site')).toHaveAttribute('lang', locale.slice(0, 2))
    await visit(page, '/#/zh')
    await expect(page.locator('.kg-site')).toHaveAttribute('lang', 'zh')
    await page.close()
  }
})

test('repeated Locate restores #28 after panning without adding history', async ({ page }) => {
  await visit(page, '/en/guide/d18?view=chart')
  await page.getByRole('button', { name: 'Save points' }).click()
  await page.getByRole('button', { name: /Locate in chart.*#28/ }).click()
  await expect(page.locator('.kg-sheet h3')).toContainText('#28')
  await page.keyboard.press('Escape')
  const target = page.locator('[data-node="seen190+183028"]')
  await expect(target).toBeInViewport({ ratio: 1 })
  const length = await page.evaluate(() => history.length)
  for (let repeat = 0; repeat < 2; repeat++) {
    await page.locator('.kg-scroller').focus()
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown')
    await expect(target).not.toBeInViewport()
    await page.keyboard.press('Control+k')
    const query = page.getByRole('searchbox')
    await query.fill('#28')
    await query.press('Enter')
    await page.getByRole('link', { name: 'Locate', exact: true }).click()
    await expect(target).toBeFocused()
    await expect(target).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => history.length)).toBe(length)
  }
})

test('record, advance and undo preserve menu focus and the traversed arm', async ({ page }) => {
  await visit(page, '/en/guide/d18?view=guide')
  await page.locator('.settings select').first().selectOption('seen444+22870')
  const answers = page.locator('.answer')
  const heading = page.locator('.checkpoint h3')
  await answers.first().press('Enter')
  await expect(page.locator('.receipt')).toContainText('Recorded #7.1 · Next #8')
  await expect(heading).toHaveText(/#8 ·/)
  await expect(heading).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(answers.first()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading).toBeFocused()
  const undo = page.locator('.receipt button')
  const column = (await undo.boundingBox())!.x
  await undo.click()
  await expect(page.locator('.receipt [role=status]')).toHaveText('Undid #8.1 · Next #8')
  expect((await undo.boundingBox())!.x).toBe(column)
  await expect(heading).toHaveText(/#8 ·/)
  await expect(heading).toBeFocused()
  await page.getByRole('link', { name: 'Flowchart' }).click()
  await expect(page.locator('[aria-current=location]')).toContainText('#8')
  const trace = page.locator('.kg-wires > path[stroke-width="3"]')
  await expect(trace).toHaveCount(2)
  await expect(trace.first()).toHaveAttribute('data-to', 'seen170+28458/0')
  await expect(trace.last()).toHaveAttribute('data-from', 'seen170+28458/0')
  await expect(trace.first()).toHaveCSS('stroke', 'rgb(0, 120, 115)')
  await page.getByRole('link', { name: 'My Guide' }).click()
  await page.locator('.receipt button').click()
  await expect(heading).toBeFocused()
  await page.getByRole('link', { name: 'Flowchart' }).click()
  await expect(trace).toHaveCount(0)
})

test('the first planned decision fits with unknown history at tablet and phone widths', async ({ page }) => {
  await visit(page, '/en/guide/air?view=guide')
  await page.locator('.settings select').first().selectOption('seen420+355798')
  await page.getByRole('link', { name: 'Flowchart' }).click()
  for (const lang of ['en', 'ja', 'zh']) {
    await page.locator('.kg-locale select').selectOption(lang)
    await expect(page.locator('html')).toHaveAttribute('lang', lang === 'zh' ? 'zh-CN' : lang)
    for (const width of [768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(page.locator(width === 768 ? '.ribbons' : '.fork-nav')).toBeVisible()
      await expect(page.locator('.history summary')).toBeVisible()
      await fits(page)
      if (width === 768) expect((await page.locator('.tools').boundingBox())!.height).toBeLessThanOrEqual(108)
      else expect((await page.locator('.kg-scroller').boundingBox())!.y).toBeLessThanOrEqual(245)
      for (const suffix of ['', '/0', '/1']) {
        const card = page.locator(`[data-node="seen163+9072${suffix}"]`)
        await expect(card).toBeInViewport({ ratio: 1 })
        if (suffix) await expect(card.locator('.kg-badge').first()).toBeInViewport({ ratio: 1 })
      }
    }
  }
})

test('download replaces a rejected clipboard attempt with the requested filename', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject() } })
  })
  await visit(page, '/en/about')
  const panel = page.locator('.markdown-export')
  await panel.locator('summary').click()
  await expect(panel).toContainText('ending spoilers')
  await panel.getByRole('button', { name: 'Copy Markdown' }).click()
  await expect(panel).toContainText('Couldn’t copy')
  const file = page.waitForEvent('download')
  await panel.getByRole('button', { name: /Download/ }).click()
  await expect(panel.locator('[aria-live]')).toHaveText('Download requested · ' + (await file).suggestedFilename())
})

test('a failed save cannot claim a successful recording', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await visit(page, '/en/guide/d18?view=guide')
  await page.locator('.answer').first().press('Enter')
  await expect(page.getByRole('alert')).toContainText('Storage unavailable')
  await expect(page.locator('.receipt [role=status]')).toBeEmpty()
  await expect(page.locator('.checkpoint h3')).toBeFocused()
})
test('Worker serves semantic localized HTML without JavaScript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL })
  for (const [path, lang, selector] of [
    ['/zh/', 'zh-CN', '.chapters a'],
    ['/en/guide/d18', 'en', '.kg-node'],
    ['/ja/about', 'ja', '.kg-editorial table'],
  ] as const) {
    const response = await page.goto(path)
    expect(response?.status()).toBe(200)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page).toHaveTitle(/AIR/)
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', baseURL + path)
    await expect(page.locator('link[hreflang]')).toHaveCount(4)
    const graph = await page.locator('script[type="application/ld+json"]').textContent()
    expect(JSON.parse(graph!)['@graph'][0].inLanguage).toBe(lang)
    await expect(page.locator('main h1').first()).toBeVisible()
    await expect(page.locator(selector).first()).not.toBeEmpty()
  }
  await page.close()
})
test('Worker negotiates Markdown, serves discovery, redirects, 404s, HEAD and sky cards', async ({
  request,
  baseURL,
}) => {
  const redirect = await request.get('/', {
    headers: { 'Accept-Language': 'de, ja-JP;q=0.8, en;q=0.5' },
    maxRedirects: 0,
  })
  expect(redirect.status()).toBe(302)
  expect(redirect.headers().location).toBe('/ja/')
  const path = '/en/guide/d18'
  const md = await request.get('/en/guide-markdown/d18')
  const alternate = await request.get(path, { headers: { Accept: 'text/markdown' } })
  for (const r of [md, alternate]) {
    expect(r.status()).toBe(200)
    expect(r.headers()['content-type']).toBe('text/markdown; charset=utf-8')
    expect(r.headers().vary).toContain('Accept')
    expect(r.headers().link).toContain(baseURL + path)
    expect(await r.text()).toContain('Tools of the trade')
  }
  expect(await alternate.text()).toBe(await md.text())
  const html = await request.get(path, { headers: { Accept: 'text/html' } })
  expect(html.headers()['content-type']).toContain('text/html')
  expect(html.headers().vary).toContain('Accept')
  for (const [url, sample] of [
    ['/llms.txt', '/en/guide-markdown/d18'],
    ['/sitemap.xml', '/ja/guide/air'],
    ['/robots.txt', '/sitemap.xml'],
    ['/plex-license.txt', 'SIL Open Font License'],
  ] as const) {
    const r = await request.get(url)
    expect(r.status()).toBe(200)
    expect(await r.text()).toContain(sample)
  }
  for (const url of [
    '/en/guide/missing',
    '/en/guide-markdown/missing',
    '/xx/about',
    '/ja/og/missing.png',
    '/en/missing',
  ]) {
    expect((await request.get(url)).status(), url).toBe(404)
  }
  for (const url of ['/zh/og/home.png', '/en/og/guide/d18.png']) {
    const r = await request.get(url)
    expect(r.status()).toBe(200)
    expect(r.headers()['content-type']).toBe('image/png')
    const bytes = await r.body()
    expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630])
  }
  for (const url of [path, '/en/guide-markdown/d18', '/zh/og/home.png', '/robots.txt']) {
    const head = await request.head(url)
    expect(head.status(), url).toBe(200)
    expect(await head.body()).toHaveLength(0)
  }
})
test('isolates fonts and split publications until requested', async ({ page }) => {
  const assets: string[] = []
  page.on('request', (req) => assets.push(new URL(req.url()).pathname))
  for (const path of ['/en/', '/zh/about', '/ja/staff', '/en/guide/d18']) {
    assets.length = 0
    await visit(page, path)
    expect(assets.some((asset) => asset.includes('plex-sc-'))).toBe(path.startsWith('/zh/'))
    expect(assets.some((asset) => asset.includes('plex-jp-'))).toBe(path.startsWith('/ja/'))
    expect(assets.join(' ')).not.toMatch(/[/](?:planner|search|d19|d23)[.-]/)
  }
  await page.locator('.find').click()
  await expect.poll(() => assets.some((asset) => /[/]search[.-]/.test(asset))).toBe(true)
  await page.keyboard.press('Escape')
  await page.locator('.switch a').nth(2).click()
  await expect.poll(() => assets.some((asset) => /[/]planner[.-]/.test(asset))).toBe(true)
})
test('legacy hash bridge preserves the language and the exact scene coordinate', async ({ page }) => {
  await visit(page, '/#/en/chart/d23/seen230+145892')
  await expect(page).toHaveURL(/d23[?]view=chart&node=seen230%2B145892$/)
  await expect(page.locator('[aria-current=location]')).toHaveAttribute('data-node', 'seen230+145892')
})
