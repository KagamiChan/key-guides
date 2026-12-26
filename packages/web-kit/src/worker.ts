import { createWorkerHandler, type WorkerExecutionContext, type WorkerOptions } from './worker-cache.ts'
export * from './worker-cache.ts'
export * from './security-headers.ts'
export function createStartWorker(options: Pick<WorkerOptions, 'discover' | 'socialCard'> = {}) {
  return {
    fetch(
      request: Request,
      env: { ASSETS: { fetch(request: Request): Promise<Response> } },
      ctx?: WorkerExecutionContext,
    ) {
      return createWorkerHandler({
        ...options,
        buildVersion: __GUIDE_VERSION__,
        fetchAsset: (req) => env.ASSETS.fetch(req),
        fetchStart: async (req) => (await import('@tanstack/react-start/server-entry')).default.fetch(req),
      })(request, ctx)
    },
  }
}
