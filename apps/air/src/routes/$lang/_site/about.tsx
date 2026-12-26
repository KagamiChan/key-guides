import { createFileRoute } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'
import { Book } from '../../../Book'
import { prepareContent } from '../../../content'
export const Route = createFileRoute('/$lang/_site/about')({
  beforeLoad: ({ context }) => prepareContent('about', context.lang),
  head: ({ match }) => metadata(match.context.lang, 'about'),
  component: Page,
})
function Page() {
  const { lang } = Route.useRouteContext()
  return (
    <Air lang={lang} view="about">
      <Book page="about" lang={lang} />
    </Air>
  )
}
