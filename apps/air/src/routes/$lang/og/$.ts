import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/$lang/og/$')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { card } = await import('../../../card.server')
        return card(request)
      },
    },
  },
})
