import type { Publication, emitPublication } from '@key-guides/compiler'

export type PublicationManifest = ReturnType<typeof emitPublication>
export type Section = Pick<Publication, 'cards' | 'diagram'>
type Artifacts = Pick<Publication, 'planner' | 'search' | 'guidebook'> & { manifest: PublicationManifest }
type Files = { [K in keyof Artifacts as `${K}.json`]: Artifacts[K] } & { [path: `sections/${string}.json`]: Section }
export type PublicationReader = <P extends keyof Files>(path: P) => Promise<Files[P]>

/** Scope the loader to one immutable publication. A failed read can be retried. */
export function createPublicationLoader(read: PublicationReader) {
  const pending = new Map<keyof Files, Promise<Files[keyof Files]>>()
  function load<P extends keyof Files>(path: P): Promise<Files[P]> {
    const cached = pending.get(path)
    if (cached) return cached as Promise<Files[P]>
    const promise = read(path).catch((error) => {
      pending.delete(path)
      throw error
    })
    pending.set(path, promise)
    return promise
  }
  const manifest = () => load('manifest.json')
  return {
    manifest,
    async section(id: string) {
      const { sections } = await manifest()
      if (!sections.some((section) => section.id === id)) throw new Error('Unknown section: ' + id)
      return load(`sections/${id}.json`)
    },
    planner: () => load('planner.json'),
    search: () => load('search.json'),
    guidebook: () => load('guidebook.json'),
  }
}
