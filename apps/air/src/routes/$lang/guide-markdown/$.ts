import { createFileRoute } from '@tanstack/react-router'
import { languageFromPrefix } from '@key-guides/web-kit/i18n'
import { markdownResponse, pageUrl } from '@key-guides/web-kit/discovery'
import { air } from '@key-guides/air/policy'
export const Route = createFileRoute('/$lang/guide-markdown/$')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const lang = languageFromPrefix(params.lang)
        const id = params._splat
        if (!lang || !id || (id !== 'all' && !air.sections.includes(id))) return new Response(null, { status: 404 })
        const { markdown } = await import('../../../markdown.server')
        return markdownResponse(
          await markdown(lang, id),
          pageUrl(new URL(request.url).origin, lang, '/guide/' + (id === 'all' ? 'intro' : id)),
        )
      },
    },
  },
})
