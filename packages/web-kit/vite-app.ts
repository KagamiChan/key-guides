import { readFileSync } from 'node:fs'
import { join } from 'node:path'
export * from './src/vite.ts'
import { LANGS, languageFromPrefix, localize, publicationManifest, type Localized } from '@key-guides/core'
import { guideSite, type Page } from './src/pages.ts'
import type { GuideSite } from './src/site.ts'
import { loadUi, m } from './src/i18n.ts'
import { guideStart, guideMdx, guideOffline, socialCards, ibmPlexFontDisplaySwap } from './src/vite.ts'
import type { UserConfig } from 'vite'

export async function guideApp(directory: string, motif: GuideSite['motif'], origin: string): Promise<UserConfig> {
  const read = (name: string) => readFileSync(join(directory, name + '.json'))
  const manifest = publicationManifest.parse(JSON.parse(read('manifest').toString()))
  await Promise.all(LANGS.map(loadUi))
  function label(
    name: 'home' | 'intro' | 'about' | 'staff' | 'timeline' | 'buy' | 'achievements' | 'calendar',
  ): Localized {
    return localize((key) => m[`ui_${name}`]({}, { locale: languageFromPrefix(key)! }))
  }
  const editorial: Page[] = (['home', 'intro', 'about', 'buy', 'staff', 'timeline'] as const).map((content) => ({
    content,
    path: content === 'home' ? '/' : content === 'intro' ? '/guide/intro' : '/' + content,
    label: label(content),
    description: localize(
      (key) =>
        readFileSync('src/content/' + content + '.' + languageFromPrefix(key) + '.mdx', 'utf8').split(/\r?\n/)[0],
    ),
  }))
  editorial.push({ path: '/achievements', label: label('achievements'), description: label('achievements') })
  for (const { day } of manifest.calendar) {
    const [month, dayNumber] = day.split('-')
    const date = Number(dayNumber)
    editorial.push({
      day,
      path: '/guide/day/' + day,
      description: label('calendar'),
      label: localize((key) =>
        month === 'unknown'
          ? m.ui_unknown_month({ day: date }, { locale: languageFromPrefix(key)! })
          : new Intl.DateTimeFormat(key, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(
              Date.UTC(2000, Number(month) - 1, date),
            ),
      ),
    })
  }
  const files = ['manifest', 'planner', 'search']
  for (const section of manifest.sections) {
    const file = 'sections/' + section.id
    files.push(file)
  }
  const site = guideSite(origin, manifest, editorial, label('home'))
  const binding: GuideSite = { site, manifest, motif }
  const base = '/publication/' + manifest.hash + '/'
  return {
    define: { __GUIDE_SITE__: JSON.stringify(binding) },
    plugins: [
      {
        name: 'guide-publication',
        applyToEnvironment: (env) => env.name === 'client',
        generateBundle() {
          for (const name of files)
            this.emitFile({ type: 'asset', fileName: base.slice(1) + name + '.json', source: read(name) })
        },
        configureServer(server) {
          server.middlewares.use(base, (req, res, next) => {
            const file = files.find((name) => req.url === '/' + name + '.json')
            if (!file) return next()
            res.setHeader('Content-Type', 'application/json')
            res.end(read(file))
          })
        },
      },
      ibmPlexFontDisplaySwap(),
      guideOffline(site.name),
      socialCards(site, motif),
      guideMdx(),
      ...guideStart(),
    ],
  }
}
