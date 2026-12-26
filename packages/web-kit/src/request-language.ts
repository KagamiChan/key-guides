import { DEFAULT_LANG, LANG_KEY, languageFromPrefix } from './language.ts'

export function preferredLanguage(acceptLanguage: string | null) {
  let best = DEFAULT_LANG
  let weight = 0
  for (const range of acceptLanguage?.split(',') ?? []) {
    const [tag, quality = 'q=1'] = range.trim().split(';')
    const lang = languageFromPrefix(tag!.toLowerCase().trim().split('-')[0]!)
    const q = Number(/^q=(\d?(?:\.\d+)?)$/i.exec(quality.trim())?.[1])
    if (lang && q > weight && q <= 1) {
      best = lang
      weight = q
    }
  }
  return best
}

export function rootRedirect(request: Request) {
  const lang = preferredLanguage(request.headers.get('accept-language'))
  return new Response(null, {
    status: 302,
    headers: {
      Location: '/' + LANG_KEY[lang] + '/' + new URL(request.url).search,
      Vary: 'Accept-Language',
      'Cache-Control': 'private, no-store',
    },
  })
}
