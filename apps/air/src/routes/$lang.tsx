import { createFileRoute, notFound } from '@tanstack/react-router'
import { languageFromPrefix } from '@key-guides/web-kit/i18n'
import { localeFontStylesheet } from '@key-guides/web-kit/fonts'
import { prepareUi } from '../i18n'
export const Route = createFileRoute('/$lang')({
  beforeLoad: async ({ params }) => {
    const lang = languageFromPrefix(params.lang)
    if (!lang) throw notFound()
    await prepareUi(lang)
    return { lang }
  },
  head: ({ match }) => {
    const href = localeFontStylesheet(match.context.lang)
    return href ? { links: [{ rel: 'stylesheet', href }] } : {}
  },
})
