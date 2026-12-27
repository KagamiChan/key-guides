import {
  publicationManifest,
  sectionArtifact,
  plannerArtifact,
  searchArtifact,
  explainSkip,
  type PublicationManifest,
  type SectionArtifact,
} from '@key-guides/core'
export function publicationSource(base: URL, read: (url: URL) => Promise<Response> = fetch) {
  const directory = new URL(base)
  if (!directory.pathname.endsWith('/')) directory.pathname += '/'
  async function json(path: string) {
    const response = await read(new URL(path + '.json', directory))
    if (!response.ok) throw Error(path + ' HTTP ' + response.status)
    return response.json()
  }
  const source = {
    async manifest() {
      const manifest = publicationManifest.parse(await json('manifest'))
      if (!directory.pathname.endsWith('/' + manifest.hash + '/')) throw Error('Publication hash mismatch')
      return manifest
    },
    async section(manifest: PublicationManifest, id: string) {
      if (!manifest.sections.some((s) => s.id === id)) throw Error('Unknown section ' + id)
      const section = sectionArtifact.parse(await json('sections/' + id))
      if (section.id !== id || section.nodes.some((n) => manifest.owners[n.id] !== id)) throw Error('Section mismatch')
      return section
    },

    async chapter(manifest: PublicationManifest, id: string) {
      const section = await source.section(manifest, id)
      const deps = new Set<string>()
      for (const node of section.nodes)
        for (const d of node.details) {
          if (d.source === 'derived' && d.fact.kind === 'checkpoint') {
            const depend = (site: string) => {
              if (manifest.owners[site] !== id) deps.add(manifest.owners[site])
            }
            depend(d.fact.otherwise)
            for (const c of d.fact.cases) {
              depend(c.target)
              for (const [site] of c.picks) depend(site)
              if (c.exclude) depend(c.exclude[0])
            }
          }
          if (d.source === 'derived' && d.fact.kind === 'skip')
            explainSkip(
              d.fact.rule,
              (ref) => {
                const owner = manifest.owners[ref.id]
                if (owner !== id) deps.add(owner)
                return ref
              },
              'en',
            )
        }
      return [section, ...(await Promise.all([...deps].map((dep) => source.section(manifest, dep))))]
    },
    async planning(manifest: PublicationManifest, sections: SectionArtifact[] = []) {
      const bySection = new Map(sections.map((s) => [s.id, s]))
      const [planner, all] = await Promise.all([
        source.planner(),
        Promise.all(manifest.sections.map((s) => bySection.get(s.id) ?? source.section(manifest, s.id))),
      ])
      return { planner, sections: all }
    },
    async planner() {
      return plannerArtifact.parse(await json('planner'))
    },
    async search() {
      return searchArtifact.parse(await json('search'))
    },
  }
  return source
}
export type PublicationSource = ReturnType<typeof publicationSource>
