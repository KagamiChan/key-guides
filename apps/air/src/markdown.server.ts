import { type Lang } from '@key-guides/web-kit/i18n'
import { air } from '@key-guides/air/policy'
import { collectSections } from './publication'
import { exportMarkdown } from './export-md'
import { prepareUi, translate } from './i18n'
export async function markdown(lang: Lang, id: string) {
  const only = id === 'all' ? undefined : id
  const [data] = await Promise.all([collectSections(only ? [only] : air.sections), prepareUi(lang)])
  return exportMarkdown(translate(lang), data, only)
}
