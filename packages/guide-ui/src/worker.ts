import { env } from 'cloudflare:workers'
import { assetSource, manifest, site } from '@key-guides/web-kit/site'
import { discovery } from '@key-guides/web-kit/discovery'
import { socialCard } from '@key-guides/web-kit/social-card'
import { createStartWorker } from '@key-guides/web-kit/worker'
import { guideMarkdown } from './markdown.ts'

export default createStartWorker({
  discover: discovery(site, guideMarkdown(assetSource(env.ASSETS), manifest, site.origin)),
  socialCard: socialCard(env.ASSETS),
})
