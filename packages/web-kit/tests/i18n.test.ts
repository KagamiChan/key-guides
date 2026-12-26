import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import {
  LANGS,
  LANG_KEY,
  DEFAULT_LANG,
  loadUi,
  hasUiCatalog,
  m,
  languageFromPrefix,
  languageFromPath,
  localeParens,
  localeSeparator,
  type Lang,
} from '@key-guides/web-kit/i18n'

function signature(locale: Lang) {
  const messages: Record<string, string | { match: Record<string, string> }[]> = JSON.parse(
    readFileSync(new URL('../messages/' + locale + '.json', import.meta.url), 'utf8'),
  )
  return Object.fromEntries(
    Object.entries(messages).map(([key, value]) => {
      const variants = typeof value === 'string' ? [value] : value.flatMap((v) => Object.values(v.match))
      const signatures = variants.map((v) => Array.from(v.matchAll(/\{(\w+)\}/g), (m) => m[1]).sort())
      for (const placeholders of signatures) expect(placeholders).toEqual(signatures[0])
      return [key, signatures[0]]
    }),
  )
}

test('message keys and placeholders match in every variant', () => {
  for (const locale of LANGS) expect(signature(locale)).toEqual(signature('en'))
})
test('locale-explicit catalogs can render interleaved requests', async () => {
  expect(hasUiCatalog('en')).toBe(false)
  expect(() => m.ui_site_guide({}, { locale: 'en' })).toThrow('not loaded')
  const requests = [...LANGS, ...LANGS].map(async (locale) => {
    const loaded = loadUi(locale)
    expect(loadUi(locale)).toBe(loaded)
    await loaded
    expect(hasUiCatalog(locale)).toBe(true)
    return m.ui_site_guide({}, { locale })
  })
  const expected = ['攻略手册', 'Guide', '攻略ガイド']
  expect(await Promise.all(requests)).toEqual([...expected, ...expected])
  expect([0, 1, 2].map((count) => m.ui_results_count({ count }, { locale: 'en' }))).toEqual([
    '0 results',
    '1 result',
    '2 results',
  ])
  expect(m.ui_save_count({ count: 1 }, { locale: 'en' })).toBe('1 save point')
  expect(m.ui_achievement_count({ count: 2 }, { locale: 'en' })).toBe('2 achievements')
})
test('locale prefixes, punctuation and language fallbacks', () => {
  expect(DEFAULT_LANG).toBe('zh-CN')
  for (const lang of LANGS) {
    expect(languageFromPrefix(LANG_KEY[lang])).toBe(lang)
    expect(languageFromPath('/' + LANG_KEY[lang] + '/guide')).toBe(lang)
  }
  expect(languageFromPath('/fr/')).toBeUndefined()
  expect(LANGS.map(localeSeparator)).toEqual([' · ', ' · ', '・'])
  expect(LANGS.map((lang) => localeParens(lang, 'A'))).toEqual(['（A）', ' (A)', '（A）'])
})
