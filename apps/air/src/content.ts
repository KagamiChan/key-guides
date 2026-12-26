import type { ComponentType } from 'react'
import type { Lang } from '@key-guides/web-kit/i18n'
type Content = ComponentType<{ components: Record<string, ComponentType<{ children?: React.ReactNode }>> }>
const pages = import.meta.glob<Content>('./content/*.mdx', { import: 'default' })
const loaded = new Map<string, Content>()
const key = (page: string, lang: Lang) => './content/' + page + '.' + lang + '.mdx'
export async function prepareContent(page: string, lang: Lang) {
  const file = key(page, lang)
  if (pages[file]) loaded.set(file, await pages[file]())
}
export function content(page: string, lang: Lang) {
  return loaded.get(key(page, lang))!
}
