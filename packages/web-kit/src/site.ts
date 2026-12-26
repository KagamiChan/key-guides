import type { PublicationManifest, Localized } from '@key-guides/core'
import type { Site } from './pages.ts'
import { publicationSource } from './publication.ts'

export type GuideSite = {
  site: Site
  manifest: PublicationManifest
  motif: 'winter' | 'sky'
  days: Record<string, { id: string; label: Localized }[]>
}
declare const __GUIDE_SITE__: GuideSite
export const { site, manifest, motif, days } = __GUIDE_SITE__
const path = '/publication/' + manifest.hash + '/'
export function assetSource(assets: { fetch(request: Request): Promise<Response> }) {
  return publicationSource(new URL(path, site.origin), (url) => assets.fetch(new Request(url)))
}
export const browserSource = publicationSource(
  new URL(path, typeof location === 'undefined' ? site.origin : location.origin),
)
