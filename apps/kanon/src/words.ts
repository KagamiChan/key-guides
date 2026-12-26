import type { Locale } from '@key-guides/ui'

export const languages = ['zh', 'en', 'ja'] as const
export function translate(locale: Locale) {
  return (zh: string, en: string, ja: string) => ({ zh, en, ja })[locale]
}
export type Translate = ReturnType<typeof translate>
export const positions = { zh: 0, en: 1, ja: 2 } as const
export const routes = {
  ayu: ['taiyaki', '亚由', 'Ayu', 'あゆ'],
  nayuki: ['clock', '名雪', 'Nayuki', '名雪'],
  makoto: ['leaf', '真琴', 'Makoto', '真琴'],
  shiori: ['crystal', '栞', 'Shiori', '栞'],
  mai: ['crescent', '舞', 'Mai', '舞'],
  sayuri: ['ribbon', '佐祐理', 'Sayuri', '佐祐理'],
  common: ['rooftops', '结局回溯', 'Ending recovery', 'エンドのやり直し'],
} as const
export function name(route: string, locale: Locale) {
  return routes[route as keyof typeof routes][positions[locale] + 1]!
}
export function dateLabel(day: number, locale: Locale) {
  return locale === 'en' ? 'January ' + day : '1月' + day + '日'
}
