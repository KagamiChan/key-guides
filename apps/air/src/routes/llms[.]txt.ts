import { createFileRoute } from '@tanstack/react-router'
import { LANGS, LANG_KEY } from '@key-guides/web-kit/i18n'
import { llmsResponse, markdownUrl, pageUrl } from '@key-guides/web-kit/discovery'
import { manifest } from '../catalog'
export const Route = createFileRoute('/llms.txt')({
  server: {
    handlers: {
      GET: ({ request }) => {
        const { origin } = new URL(request.url)
        return llmsResponse(
          'AIR',
          'Steam walkthrough · ' + manifest.build + ' · ' + manifest.counts.menus + ' choice menus',
          LANGS.flatMap((lang) => [
            { label: lang + ' · AIR', href: pageUrl(origin, lang, '/guide/intro') },
            ...manifest.sections.map(({ id, title }) => ({
              label: title[LANG_KEY[lang]],
              href: markdownUrl(origin, lang, id),
            })),
          ]),
        )
      },
    },
  },
})
