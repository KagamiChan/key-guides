import type { Lang } from '@key-guides/core'
import type * as UiCatalogModule from './paraglide/messages/en.js'
export const LANGUAGE_LABELS: Record<Lang, string> = {
  'zh-CN': '中文',
  en: 'English',
  ja: '日本語',
}
export { LANG_KEY, localeSeparator } from '@key-guides/core'

type UiCatalog = typeof UiCatalogModule
type UiCatalogFn = (inputs: unknown) => string

const uiLoaders: Record<Lang, () => Promise<UiCatalog>> = {
  'zh-CN': () => import('./paraglide/messages/zh-CN.js'),
  en: () => import('./paraglide/messages/en.js'),
  ja: () => import('./paraglide/messages/ja.js'),
}

const catalogs = new Map<Lang, UiCatalog>()
export async function loadUi(locale: Lang) {
  if (!catalogs.has(locale)) catalogs.set(locale, await uiLoaders[locale]())
  return catalogs.get(locale)!
}
type Messages = { [K in keyof UiCatalog]: (input: Parameters<UiCatalog[K]>[0], options: { locale: Lang }) => string }
export const m = new Proxy({} as Messages, {
  get(_target, key: keyof UiCatalog) {
    return (input: unknown, { locale }: { locale: Lang }) => {
      const catalog = catalogs.get(locale)
      if (!catalog) throw Error('Load UI catalog before rendering ' + locale)
      return (catalog[key] as UiCatalogFn)(input)
    }
  },
})
export { skipExplanation } from './skip-explanation.ts'
