import { createFileRoute } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'
import { Book } from '../../../Book'
import { prepareContent } from '../../../content'
export const Route = createFileRoute('/$lang/guide/intro')({
  beforeLoad: ({ context }) => prepareContent('intro', context.lang),
  validateSearch: ({ node }: Record<string, unknown>) => ({
    node: typeof node === 'number' && Number.isInteger(node) ? node : undefined,
  }),
  head: ({ match }) => metadata(match.context.lang, 'intro'),
  component: Page,
})
function Page() {
  const { lang } = Route.useRouteContext()
  const { node } = Route.useSearch()
  return (
    <Air lang={lang} view="intro">
      <Book page="intro" lang={lang} node={node?.toString()} />
    </Air>
  )
}
