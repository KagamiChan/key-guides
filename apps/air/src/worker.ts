import { createWorkerHandler, type AssetEnv, type WorkerExecutionContext } from '@key-guides/web-kit/worker'
import { serveGuide } from '@key-guides/web-kit/discovery'
import { air } from '@key-guides/air/policy'
import { languageFromPrefix } from '@key-guides/web-kit/i18n'

declare const __BUILD_SHA__: string
export default {
  fetch(request: Request, env: AssetEnv, ctx: WorkerExecutionContext) {
    return createWorkerHandler({
      buildVersion: __BUILD_SHA__,
      fetchAsset: (req) => env.ASSETS.fetch(req),
      async fetchStart(req) {
        const get = req.method === 'HEAD' ? new Request(req, { method: 'GET' }) : req
        const html = async () => {
          const { default: start } = await import('@tanstack/react-start/server-entry')
          return start.fetch(get)
        }
        const url = new URL(req.url)
        const [, prefix, part, id, ...rest] = url.pathname.split('/')
        const lang = languageFromPrefix(prefix!)
        if (get.method === 'GET' && lang && part === 'guide' && id && !rest.length && air.sections.includes(id)) {
          return serveGuide(get, {
            canonical: url.origin + url.pathname,
            html,
            markdown: async () => {
              const { markdown } = await import('./markdown.server')
              return markdown(lang, id)
            },
          })
        }
        return html()
      },
    })(request, ctx)
  },
}
