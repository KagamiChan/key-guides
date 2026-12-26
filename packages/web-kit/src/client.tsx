import { StartClient } from '@tanstack/react-start/client'
import { hydrateRoot } from 'react-dom/client'
import { DEFAULT_LANG, languageFromPath } from '@key-guides/core'
import { loadUi } from './i18n.ts'

async function hydrate() {
  await loadUi(languageFromPath(location.pathname) ?? DEFAULT_LANG)
  hydrateRoot(document, <StartClient />)
}
void hydrate()
