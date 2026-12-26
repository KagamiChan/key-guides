import { createRootRoute } from '@tanstack/react-router'
import { GuideDocument } from '@key-guides/web-kit/start'
import '../theme.css'

export const Route = createRootRoute({ shellComponent: GuideDocument, notFoundComponent: () => <main>404</main> })
