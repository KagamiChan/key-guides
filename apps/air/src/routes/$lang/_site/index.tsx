import { createFileRoute } from '@tanstack/react-router'
import { Air } from '../../../Air'
import { metadata } from '../../../seo'
export const Route = createFileRoute('/$lang/_site/')({
  head: ({ match }) => metadata(match.context.lang, 'home'),
  component: Home,
})
function Home() {
  return <Air view="home" lang={Route.useRouteContext().lang} />
}
