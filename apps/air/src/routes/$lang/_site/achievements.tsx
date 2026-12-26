import { createFileRoute } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'

export const Route = createFileRoute('/$lang/_site/achievements')({
  validateSearch: ({ node }: Record<string, unknown>) => ({ node: typeof node === 'string' ? node : undefined }),
  head: ({ match }) => metadata(match.context.lang, 'achievements'),
  component: Page,
})
function Page() {
  const { lang } = Route.useRouteContext()
  const { node } = Route.useSearch()
  return <Air lang={lang} view="achievements" node={node} />
}
