import { createRootRoute } from '@tanstack/react-router'
import { GuideDocument, MissingPage } from '@key-guides/web-kit/start'
import '../theme.css'

export const Route = createRootRoute({ shellComponent: GuideDocument, notFoundComponent: MissingPage })
