import { createFileRoute } from '@tanstack/react-router'
import { sitemapResponse } from '@key-guides/web-kit/discovery'
import { paths } from '../paths'
export const Route = createFileRoute('/sitemap.xml')({
  server: { handlers: { GET: ({ request }) => sitemapResponse(new URL(request.url).origin, paths) } },
})
