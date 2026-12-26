import { createFileRoute } from '@tanstack/react-router'
import { rootRedirect } from '@key-guides/web-kit/discovery'
export const Route = createFileRoute('/')({ server: { handlers: { GET: ({ request }) => rootRedirect(request) } } })
