import { messages, type Locale } from '@key-guides/ui'
import { LANG_KEY, loadUi, type Lang } from '@key-guides/web-kit/i18n'
import type labels from '../messages/en.json'
type Catalog = Record<keyof typeof labels, () => string>
const catalogs = import.meta.glob<Catalog>('./paraglide/messages/{en,ja,zh-CN}.js')
type Camel<S extends string> = S extends `${infer First}_${infer Rest}` ? `${First}${Capitalize<Camel<Rest>>}` : S
type Labels = {
  [K in keyof Catalog as K extends `air_${infer Name}` ? Camel<Name> : never]: string
}
function localize(locale: Locale, catalog: Catalog) {
  const column = { zh: 0, en: 1, ja: 2 }[locale]
  const text = (triple: readonly (string | null)[]) => triple[column] ?? ''
  const app = Object.fromEntries(
    Object.entries(catalog).map(([key, label]) => [
      key.slice(4).replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      label(),
    ]),
  ) as Labels
  const answers = (n: number) => `${n}\u00a0${n === 1 ? app.oneAnswer : app.choices}`
  return { ...messages[locale], ...app, locale, text, answers }
}
export type Copy = ReturnType<typeof localize>
const translations = new Map<Lang, Copy>()
export async function prepareUi(lang: Lang) {
  const [catalog] = await Promise.all([catalogs['./paraglide/messages/' + lang + '.js']!(), loadUi(lang)])
  translations.set(lang, localize(LANG_KEY[lang], catalog))
}
export function translate(lang: Lang) {
  return translations.get(lang)!
}
