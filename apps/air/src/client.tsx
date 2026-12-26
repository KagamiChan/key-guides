import { StartClient } from '@tanstack/react-start/client'
import { hydrateRoot } from 'react-dom/client'
import { DEFAULT_LANG, languageFromPath } from '@key-guides/web-kit/i18n'
import { prepareUi } from './i18n'
import { prepareContent } from './content'
import { legacyPath } from './paths'

async function start() {
  const legacy = legacyPath(location.hash)
  if (legacy) {
    location.replace(legacy)
    return
  }
  const lang = languageFromPath(location.pathname) ?? DEFAULT_LANG
  await Promise.all([prepareUi(lang), prepareContent(location.pathname.split('/').at(-1)!, lang)])
  hydrateRoot(document, <StartClient />)
}
void start()
