import { DEFAULT_LANG, LANG_KEY, LANGS, type Lang } from './language.ts'

export function pageUrl(origin: string, lang: Lang, path: string) {
  return new URL('/' + LANG_KEY[lang] + path, origin).href
}

export function languageAlternates(origin: string, path: string) {
  return [
    ...LANGS.map((lang) => ({ hrefLang: lang, href: pageUrl(origin, lang, path) })),
    { hrefLang: 'x-default', href: pageUrl(origin, DEFAULT_LANG, path) },
  ]
}

export function markdownUrl(origin: string, lang: Lang, section: string) {
  return pageUrl(origin, lang, '/guide-markdown/' + encodeURIComponent(section))
}
