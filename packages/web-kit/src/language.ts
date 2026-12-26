export const LANGS = ['zh-CN', 'en', 'ja'] as const
export type Lang = (typeof LANGS)[number]
export const LANG_KEY = { 'zh-CN': 'zh', en: 'en', ja: 'ja' } as const
export type LangKey = (typeof LANG_KEY)[Lang]

export function isLang(value: string | null | undefined): value is Lang {
  return value === 'zh-CN' || value === 'en' || value === 'ja'
}

export const DEFAULT_LANG: Lang = 'zh-CN'

export function languageFromPrefix(prefix: string): Lang | undefined {
  return LANGS.find((lang) => LANG_KEY[lang] === prefix)
}

export function languageFromPath(pathname: string): Lang | undefined {
  return languageFromPrefix(pathname.split('/')[1] ?? '')
}

export function localeSeparator(lang: Lang | LangKey): string {
  return lang === 'ja' ? '・' : ' · '
}

export function localeSlash(lang: Lang | LangKey): string {
  return lang === 'ja' ? '／' : ' / '
}

export function localeParenPair(lang: Lang | LangKey, spaced = false): readonly [open: string, close: string] {
  return lang === 'en' ? [spaced ? ' (' : '(', ')'] : ['（', '）']
}

export function localeParens(lang: Lang | LangKey, text: string): string {
  const [open, close] = localeParenPair(lang, true)
  return open + text + close
}
