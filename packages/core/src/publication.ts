import { z } from 'zod'
import { id, index } from './references.ts'
import { localized } from './language.ts'
import { nodeSchema } from './node-schema.ts'
import { plannerGraph, pick, handoff } from './planner/replay.ts'

export const sectionId = z.string().regex(/^[a-z0-9-]+$/)
export const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const route = z.strictObject({ id: sectionId, label: localized, markers: z.array(index).min(1) })
export const achievement = z.strictObject({
  apiKey: z.string().regex(/^ACHIEVEMENT_\d{3}$/),
  hidden: z.boolean(),
  title: localized,
  description: localized,
})
export const publicationManifest = z.strictObject({
  game: id,
  build: index,
  hash,
  sections: z.array(z.strictObject({ id: sectionId, chapter: id, label: localized })).min(1),
  routes: z.array(route),
  calendar: z.array(id),
  achievements: z.array(
    z.discriminatedUnion('status', [
      achievement.extend({ status: z.literal('marked'), exit: id }),
      achievement.extend({ status: z.enum(['external', 'unverified']) }),
    ]),
  ),
  owners: z.record(id, sectionId),
})
export type PublicationManifest = z.infer<typeof publicationManifest>
const point = { x: index, y: index }
export const sectionArtifact = z.strictObject({
  id: sectionId,
  nodes: z.array(nodeSchema),
  cards: z.array(z.strictObject({ id, ...point, width: z.int().positive(), height: z.int().positive(), rank: index })),
  edges: z.array(
    z.strictObject({
      from: id,
      to: id,
      port: index,
      kind: z.enum(['flow', 'requires', 'marker']),
      track: index,
      rows: z.array(index).optional(),
    }),
  ),
  links: z.array(z.strictObject({ from: id, to: id, section: sectionId, rows: z.array(index) })),
})
export type SectionArtifact = z.infer<typeof sectionArtifact>
export const guidance = z.strictObject({
  plans: z.array(
    z.strictObject({ exit: id, witness: z.array(pick), required: z.array(pick), optional: z.array(pick) }),
  ),
  targets: z.array(z.strictObject({ root: index, plan: index })),
  nodes: z.array(
    z.strictObject({
      reachable: z.strictObject({ exits: z.array(id).min(1), carry: z.array(index) }),
      effect: z.enum(['ending_fork', 'carry_fork', 'no_exit_change']).optional(),
      choices: z.array(z.strictObject({ excludes: z.array(id), commitsTo: id.nullable() })),
    }),
  ),
})
export const plannerArtifact = z.strictObject({
  graph: plannerGraph,
  guidance,
  handoff: handoff.optional(),
  clearBits: z.record(id, index),
  scoreRegister: index.optional(),
  saves: z.array(z.strictObject({ menu: id, rows: z.array(index).min(1) })),
})
export type PlannerArtifact = z.infer<typeof plannerArtifact>
export const searchArtifact = z.strictObject({
  documents: z.array(
    z.strictObject({
      id,
      section: sectionId,
      kind: z.enum(nodeSchema.options.map((o) => o.shape.kind.value)),
      text: localized,
    }),
  ),
})
export type SearchArtifact = z.infer<typeof searchArtifact>
export type Publication = {
  manifest: PublicationManifest
  sections: SectionArtifact[]
  planner: PlannerArtifact
  search: SearchArtifact
}
