import type * as English from './paraglide/messages/en.js'
import type { Lang } from './language.ts'
export * from './language.ts'
export const LANGUAGE_LABELS: Record<Lang, string> = { 'zh-CN': '中文', en: 'English', ja: '日本語' }

type Catalog = typeof English
const loaders: Record<Lang, () => Promise<Catalog>> = {
  'zh-CN': () => import('./paraglide/messages/zh-CN.js'),
  en: () => import('./paraglide/messages/en.js'),
  ja: () => import('./paraglide/messages/ja.js'),
}
const pending = new Map<Lang, Promise<Catalog>>()
const catalogs = new Map<Lang, Catalog>()
export function hasUiCatalog(lang: Lang) {
  return catalogs.has(lang)
}
export function loadUi(lang: Lang) {
  const existing = pending.get(lang)
  if (existing) return existing
  const promise = loaders[lang]().then(
    (catalog) => {
      catalogs.set(lang, catalog)
      return catalog
    },
    (error) => {
      pending.delete(lang)
      throw error
    },
  )
  pending.set(lang, promise)
  return promise
}

type Messages = {
  [K in keyof Catalog]: (inputs: Parameters<Catalog[K]>[0], options: { locale: Lang }) => ReturnType<Catalog[K]>
}
export const m = new Proxy({} as Messages, {
  get(_target, key) {
    if (typeof key !== 'string') return undefined
    return (inputs: never, { locale }: { locale: Lang }) => {
      const catalog = catalogs.get(locale)
      if (!catalog) throw new Error('UI catalog not loaded: ' + locale)
      return catalog[key as keyof Catalog](inputs)
    }
  },
})
