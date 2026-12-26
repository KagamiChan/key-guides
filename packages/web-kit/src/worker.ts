import { createWorkerHandler, type WorkerExecutionContext, type CachePolicy } from './worker-cache.ts'
export * from './worker-cache.ts'
export * from './security-headers.ts'
export * from './agent-http.ts'

export interface AssetEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

export function createStartWorker(policy: CachePolicy) {
  return {
    fetch(request: Request, env: AssetEnv, ctx: WorkerExecutionContext) {
      return createWorkerHandler({
        ...policy,
        fetchAsset: (req) => env.ASSETS.fetch(req),
        async fetchStart(req) {
          const { default: start } = await import('@tanstack/react-start/server-entry')
          return start.fetch(req)
        },
      })(request, ctx)
    },
  }
}
