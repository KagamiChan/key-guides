import { z } from 'zod'
export const LANGS = ['zh-CN', 'en', 'ja'] as const
export type Lang = (typeof LANGS)[number]
export const LANG_KEY = { 'zh-CN': 'zh', en: 'en', ja: 'ja' } as const
export type LangKey = (typeof LANG_KEY)[Lang]
export const DEFAULT_LANG: Lang = 'zh-CN'
export const localized = z.strictObject({
  zh: z.string().regex(/\S/),
  en: z.string().regex(/\S/),
  ja: z.string().regex(/\S/),
})
export type Localized = Record<LangKey, string>
export function languageFromPrefix(prefix: string) {
  return LANGS.find((lang) => LANG_KEY[lang] === prefix)
}
export function languageFromPath(path: string) {
  return languageFromPrefix(path.split('/')[1])
}
export function localeSeparator(lang: Lang | LangKey) {
  return lang === 'ja' ? '・' : ' · '
}
export function localeParens(lang: Lang | LangKey, text: string) {
  return lang === 'en' ? ' (' + text + ')' : '（' + text + '）'
}
export function localize(f: (key: LangKey) => string): Localized {
  return { zh: f('zh'), en: f('en'), ja: f('ja') }
}

export function speakerName(text: string) {
  return /^@([^@\r\n]+)@(?=\S)/u.exec(text)?.[1]
}

export function visibleLabel(value: { label: Localized; full?: Localized }, spoilers: boolean) {
  return spoilers && value.full ? value.full : value.label
}
