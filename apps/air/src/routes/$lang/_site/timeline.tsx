import { createFileRoute } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'
import { Book } from '../../../Book'
import { prepareContent } from '../../../content'
export const Route = createFileRoute('/$lang/_site/timeline')({
  beforeLoad: ({ context }) => prepareContent('timeline', context.lang),
  head: ({ match }) => metadata(match.context.lang, 'timeline'),
  component: Page,
})
function Page() {
  const { lang } = Route.useRouteContext()
  return (
    <Air lang={lang} view="timeline">
      <Book page="timeline" lang={lang} />
    </Air>
  )
}
