import { explainSkip, LANG_KEY, type GuideRef, type ReferenceToken, type SkipCause, type Lang } from '@key-guides/core'
import { m } from './i18n.ts'

export function skipExplanation(rule: SkipCause, resolve: (ref: GuideRef) => ReferenceToken, locale: Lang) {
  const { when, bypasses } = explainSkip(rule, resolve, LANG_KEY[locale])
  return [
    [m.ui_skip({}, { locale }) + ' — ', ...when],
    ...bypasses.map((parts) => [m.ui_bypass({}, { locale }) + ' — ', ...parts]),
  ]
}
