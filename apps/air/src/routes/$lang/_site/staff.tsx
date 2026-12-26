import { createFileRoute } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'
import { Book } from '../../../Book'
import { prepareContent } from '../../../content'
export const Route = createFileRoute('/$lang/_site/staff')({
  beforeLoad: ({ context }) => prepareContent('staff', context.lang),
  head: ({ match }) => metadata(match.context.lang, 'staff'),
  component: Page,
})
function Page() {
  const { lang } = Route.useRouteContext()
  return (
    <Air lang={lang} view="staff">
      <Book page="staff" lang={lang} />
    </Air>
  )
}
