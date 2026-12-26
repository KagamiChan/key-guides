import type { Lang } from '@key-guides/core'
import plexSansUrl from './plex-sans.css?url'
import plexScUrl from './plex-sc.css?url'
import plexJpUrl from './plex-jp.css?url'

export { plexSansUrl, plexScUrl, plexJpUrl }

/**
 * Returns the self-hosted locale-specific IBM Plex stylesheet URL for the
 * active document language. Latin IBM Plex Sans is always loaded at the root.
 */
export function localeFontStylesheet(lang: Lang): string | null {
  if (lang === 'zh-CN') return plexScUrl
  if (lang === 'ja') return plexJpUrl
  return null
}
