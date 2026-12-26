import { createFileRoute, notFound } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'
import { publication } from '../../../publication'
import { manifest } from '../../../catalog'
import { translate } from '../../../i18n'

export const Route = createFileRoute('/$lang/guide/$section')({
  validateSearch: ({
    view,
    node,
  }: Record<string, unknown>): { view?: 'reading' | 'chart' | 'guide' | 'progress'; node?: string } => ({
    view: view === 'reading' || view === 'chart' || view === 'guide' || view === 'progress' ? view : undefined,
    node: typeof node === 'string' ? node : undefined,
  }),
  loader: async ({ params }) => {
    if (!manifest.sections.some((s) => s.id === params.section)) throw notFound()
    return publication.section(params.section)
  },
  head: ({ match, params }) => {
    const lang = match.context.lang
    const section = manifest.sections.find((item) => item.id === params.section)
    return section ? metadata(lang, 'guide', section.id, section.title[translate(lang).locale]) : {}
  },
  component: Chapter,
})
function Chapter() {
  const { lang } = Route.useRouteContext()
  const { view, node } = Route.useSearch()
  const { section } = Route.useParams()
  const slice = Route.useLoaderData()
  return (
    <Air
      lang={lang}
      view={view === 'reading' ? 'read' : (view ?? 'chart')}
      section={section}
      node={node}
      slice={slice}
    />
  )
}
