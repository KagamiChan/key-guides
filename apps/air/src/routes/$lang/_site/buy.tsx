import { createFileRoute } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'
import { Book } from '../../../Book'
import { prepareContent } from '../../../content'
export const Route = createFileRoute('/$lang/_site/buy')({
  beforeLoad: ({ context }) => prepareContent('buy', context.lang),
  head: ({ match }) => metadata(match.context.lang, 'buy'),
  component: Page,
})
function Page() {
  const { lang } = Route.useRouteContext()
  return (
    <Air lang={lang} view="buy">
      <Book page="buy" lang={lang} />
    </Air>
  )
}
