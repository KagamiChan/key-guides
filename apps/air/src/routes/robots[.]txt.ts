import { createFileRoute } from '@tanstack/react-router'
import { robotsResponse } from '@key-guides/web-kit/discovery'
export const Route = createFileRoute('/robots.txt')({
  server: { handlers: { GET: ({ request }) => robotsResponse(new URL(request.url).origin) } },
})
