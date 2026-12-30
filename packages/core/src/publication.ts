import { z } from 'zod'
import { id, index, referenceToken } from './references.ts'
import { localized } from './language.ts'
import { conditionPartition, nodeSchema } from './node-schema.ts'
import { gateCut } from './skip-causes.ts'
import { eventGoal } from './planner/events.ts'
import { plannerGraph, pick, handoff } from './planner/replay.ts'

export const sectionId = z.string().regex(/^[a-z0-9-]+$/)
export const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const route = z.strictObject({
  id: sectionId,
  section: sectionId,
  parent: sectionId.optional(),
  label: localized,
})
export const achievement = z.strictObject({
  apiKey: z.string().regex(/^ACHIEVEMENT_\d{3}$/),
  hidden: z.boolean(),
  title: localized,
  description: localized,
})
export const gallerySummary = z.strictObject({
  slots: index,
  images: index,
  loaded: index,
  tracks: index,
  referenced: index,
})
export const externalGaps = z.tuple([
  z.literal('nativeRefinement'),
  z.literal('diskPersistence'),
  z.literal('reloadPrecedence'),
  z.literal('steamGrant'),
])
export const chapterUnlock = z.strictObject({ scene: id, flags: z.array(index).min(1) })
export const publicationManifest = z.strictObject({
  game: id,
  build: index,
  hash,
  sections: z.array(z.strictObject({ id: sectionId, label: localized })).min(1),
  routes: z.array(route),
  calendar: z.array(
    z.strictObject({
      day: z.string().regex(/^(?:0[1-9]|1[0-2]|unknown)-(?:0[1-9]|[12]\d|3[01])$/),
      menus: z.array(z.strictObject({ id, label: localized })).min(1),
    }),
  ),
  trustBoundary: z.strictObject({
    gaps: externalGaps,
    achievementCeiling: z.literal('native_request_checked'),
    grants: z.tuple([]),
  }),
  chapterUnlocks: z.array(chapterUnlock.extend({ section: sectionId, sources: z.array(referenceToken).min(1) })),
  // Native request evidence never establishes a Steam grant.
  achievements: z.array(achievement.extend({ status: z.enum(['unverified', 'native_request_checked']) })),
  gallery: gallerySummary,
  markedExits: index,
  entry: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('history'), sources: z.array(referenceToken).min(1) }),
    z.strictObject({ kind: z.literal('carry'), section: sectionId, source: referenceToken, menu: referenceToken }),
  ]),
  exits: z.array(id),
  owners: z.record(id, sectionId),
})
export type PublicationManifest = z.infer<typeof publicationManifest>
const point = { x: index, y: index }
export const sectionArtifact = z.strictObject({
  id: sectionId,
  nodes: z.array(nodeSchema),
  partitions: z.array(conditionPartition),
  cards: z.array(z.strictObject({ id, ...point, width: z.int().positive(), height: z.int().positive(), rank: index })),
  edges: z.array(
    z.strictObject({
      from: id,
      to: id,
      port: index,
      kind: z.enum(['flow', 'requires']),
      points: z.array(z.tuple([z.number().nonnegative(), z.number().nonnegative()])).min(2),
      rows: z.array(index).optional(),
    }),
  ),
  links: z.array(z.strictObject({ from: id, to: id, section: sectionId, rows: z.array(index) })),
})
export type SectionArtifact = z.infer<typeof sectionArtifact>
export const guidance = z.strictObject({
  requiredBits: z.record(id, z.array(index)),
  groups: z.array(z.strictObject({ id: sectionId, exits: z.array(id).min(1) })),
  plans: z.array(z.strictObject({ exit: id, witness: z.array(pick), required: z.array(pick) })),
  targets: z.array(z.strictObject({ root: index, plan: index })),
  nodes: z.array(
    z.strictObject({
      next: z.array(index),
      reachable: z.strictObject({ exits: z.array(id).min(1), carry: z.array(index) }),
      changes: z.strictObject({ exits: z.boolean(), carry: z.boolean() }),
      choices: z.array(z.strictObject({ excludes: z.array(id), routes: z.array(sectionId), commitsTo: id.nullable() })),
    }),
  ),
})
export const historyAxis = z.strictObject({
  id: sectionId,
  bit: index,
  register: index,
  exit: id,
  roots: z.array(index).min(1),
})
const save = { menu: id, rows: z.array(index).min(1) }
export const displayPath = z.strictObject({
  pick,
  rows: z.array(index).min(1),
  via: z.array(z.tuple([id, z.boolean()])).min(1),
  target: id,
})
export function pathNodes({ pick, via, target }: z.infer<typeof displayPath>) {
  return [pick.join(':'), ...via.flatMap(([id, pass]) => [id, id + ':' + Number(pass)]), target]
}
const observation = z.strictObject({
  site: id,
  linked: z.boolean(),
  yesPass: z.boolean(),
  shown: z.boolean(),
  collapse: z.strictObject({ dimension: z.enum(['nextMenu', 'ending', 'checkpoint']), target: id }).nullable(),
  eventArms: z.array(z.boolean()),
  passCounters: z.array(index),
  failCounters: z.array(index),
})
const choiceObservation = observation.extend({ basis: z.enum(['picked', 'carried']), pick })
export const conditionAudit = z.discriminatedUnion('strength', [
  observation.extend({
    basis: z.enum(['priorClear', 'phase', 'threshold', 'outcomes']),
    pick: z.null(),
    strength: z.literal('localEquivalence'),
    witness: z.null(),
  }),
  choiceObservation.extend({ strength: z.literal('nonFlippable'), witness: z.null() }),
  choiceObservation.extend({
    strength: z.literal('independentCausal'),
    witness: z.strictObject({
      history: index,
      prior: z.array(pick),
      pick,
      alternative: index,
      later: z.array(pick),
    }),
  }),
])
export const plannerArtifact = z.strictObject({
  conditionAudit: z.array(conditionAudit),
  gateCuts: z.array(gateCut),
  paths: z.array(displayPath),
  compounds: z.array(conditionPartition),
  graph: plannerGraph,
  events: z.array(eventGoal),
  guidance,
  handoff: handoff.optional(),
  historyAxes: z.array(historyAxis),
  saves: z.array(
    z.discriminatedUnion('kind', [
      z.strictObject({ ...save, kind: z.literal('compare'), dimension: z.enum(['carry', 'exits']) }),
      z.strictObject({
        ...save,
        kind: z.literal('events'),
        linked: z.boolean(),
        comparisons: z.array(z.strictObject({ row: index, outcomes: z.array(z.array(id)) })).min(1),
      }),
      z.strictObject({ ...save, kind: z.literal('resume'), exits: z.array(id).min(1) }),
    ]),
  ),
})
export type PlannerArtifact = z.infer<typeof plannerArtifact>
export const searchArtifact = z.strictObject({
  documents: z.array(
    z.strictObject({
      id,
      section: sectionId,
      kind: z.enum(nodeSchema.options.map((o) => o.shape.kind.value)),
      facets: z.array(z.enum(['condition', 'inherited', 'points_check', 'score', 'save_points'])),
      text: localized,
      revealed: localized.optional(),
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
