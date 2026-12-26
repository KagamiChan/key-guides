import {
  localize,
  localeSeparator,
  LANG_KEY,
  type Lang,
  type Localized,
  type PublicationManifest,
} from '@key-guides/core'
export type Page = {
  path: string
  label: Localized
  description: Localized
} & (
  | { section: string; day?: never; content?: never }
  | { section?: never; day: string; content?: never }
  | { section?: never; day?: never; content?: string }
)
export type Site = { origin: string; name: string; pages: Page[] }
export function guideSite(
  origin: string,
  manifest: PublicationManifest,
  editorial: Page[],
  description: Localized,
): Site {
  return {
    origin: new URL(origin).origin,
    name: manifest.game,
    pages: [
      ...editorial,
      ...manifest.sections.map(({ id, label }) => ({
        section: id,
        path: '/guide/' + id,
        label,
        description: localize((key) => label[key] + localeSeparator(key) + description[key]),
      })),
    ],
  }
}
export function pageUrl(site: Site, page: Page, lang: Lang) {
  return site.origin + '/' + LANG_KEY[lang] + page.path
}
export function markdownPath(lang: Lang, section: string) {
  return '/' + LANG_KEY[lang] + '/guide-markdown/' + section
}
export function imagePath(locale: Lang, page: Page) {
  return '/' + LANG_KEY[locale] + '/og' + (page.path === '/' ? '/home' : page.path) + '.png'
}
