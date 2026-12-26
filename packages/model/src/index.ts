import { z } from 'zod'

const id = z.string().regex(/^[\w+./-]+$/)
const scene = z.string().regex(/^seen\d{3}$/)
const site = z.string().regex(/^seen\d{3}\+\d+$/)
const gate = z.string().regex(/^gate\/[\w+/-]+$/)
const ref = z.union([site, gate])
const root = z.string().regex(/^seen\d{3}\/[0-3]$/)
const uint = z.int().nonnegative()
const positive = z.int().positive()
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const text = z.string().regex(/\S/)
const triple = z.tuple([text, text, text])
export const localizedSchema = z.strictObject({ zh: text, en: text, ja: text })
export type Localized = z.infer<typeof localizedSchema>
export type Locale = keyof Localized
export function localized([zh, en, ja]: z.infer<typeof triple>): Localized {
  return { zh, en, ja }
}

export const SkipCauseSchema = z.strictObject({
  id: ref,
  symptom: triple,
  cause: triple,
  refs: z.array(z.strictObject({ menu: site, pick: uint.optional(), label: triple })),
})
export type SkipCause = z.infer<typeof SkipCauseSchema>

export const SavePointSchema = z.strictObject({
  id,
  chapter: id,
  menu: site,
  date: triple,
  title: triple,
  purpose: triple,
  branches: z.array(z.strictObject({ label: triple, pick: uint, leadsTo: triple })).nonempty(),
})
export type SavePoint = z.infer<typeof SavePointSchema>

const achievement = {
  id,
  apiKey: z.string().regex(/^ACHIEVEMENT_\d{3}$/),
  title: triple,
  description: triple,
  unlockHint: triple,
}
export const AchievementSchema = z.discriminatedUnion('hidden', [
  z.strictObject({ ...achievement, hidden: z.literal(true), marker: positive, exitId: site }),
  z.strictObject({
    ...achievement,
    hidden: z.literal(false),
    marker: z.never().optional(),
    exitId: z.never().optional(),
  }),
])
export type Achievement = z.infer<typeof AchievementSchema>

const sections = z.array(z.strictObject({ heading: triple, body: triple })).nonempty()
const https = z.url({ protocol: /^https$/ })
const citation = z.strictObject({ label: triple, url: https })
const sources = z.array(citation).nonempty()
const fact = z.strictObject({ label: triple, value: triple })
const credit = z.strictObject({ name: triple, role: triple })
const staffGroup = z.strictObject({
  id,
  title: triple,
  scope: triple.optional(),
  columns: z.tuple([triple, triple]).optional(),
  sources: sources.optional(),
  rows: z.array(credit.extend({ note: triple.optional(), sources: sources.optional() })).nonempty(),
})
const editionLink = citation.extend({ kind: z.enum(['store', 'manual', 'official']).optional() }).refine(
  ({ url, kind }) => {
    if (!kind || kind === 'official') return true
    const target = URL.parse(url)
    if (target?.hostname !== 'store.steampowered.com') return true
    return kind === 'manual' ? /^\/manual\/\d+\/?$/.test(target.pathname) : /^\/app\/\d+(?:\/|$)/.test(target.pathname)
  },
  { message: 'Steam store and manual links must point to their respective app or manual pages' },
)

export const EditorialBundleSchema = z.strictObject({
  intro: sections,
  timelineScope: triple.optional(),
  timeline: z
    .array(
      z.strictObject({
        date: z.union([z.iso.date(), z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/)]),
        tag: z.enum(['game', 'console', 'anime', 'release', 'pc', 'steam', 'media']),
        title: triple,
        summary: triple,
        source: citation.optional(),
      }),
    )
    .nonempty(),
  staff: z.array(credit).nonempty(),
  staffGroups: z
    .array(staffGroup)
    .nonempty()
    .refine((groups) => new Set(groups.map((group) => group.id)).size === groups.length, 'Duplicate staff group ID')
    .optional(),
  editions: z
    .array(
      z.strictObject({
        title: triple,
        summary: triple,
        features: z.array(triple).nonempty(),
        url: https.optional(),
        links: z.array(editionLink).nonempty().optional(),
      }),
    )
    .nonempty(),
  comparisonRows: z
    .array(
      z.strictObject({
        feature: triple,
        steam: triple,
        switch: triple,
        legacy: triple,
      }),
    )
    .nonempty()
    .optional(),
  about: z.strictObject({
    sections,
    verification: z.array(fact).nonempty(),
    licenses: z
      .array(fact.extend({ url: https.optional() }))
      .nonempty()
      .optional(),
    errata: z.strictObject({ body: triple, template: triple.optional(), link: citation.optional() }).optional(),
    sources: sources.optional(),
  }),
})
export type EditorialBundle = z.infer<typeof EditorialBundleSchema>

const pick = z.tuple([site, uint])
export type Pick = z.infer<typeof pick>
export type Predicate =
  | ['picked' | 'carried', string, number]
  | ['visited', string]
  | ['clear' | 'score', number]
  | ['not', Predicate]
  | ['and' | 'or', Predicate, Predicate, ...Predicate[]]

export const predicateSchema: z.ZodType<Predicate> = z.lazy(() =>
  z.union([
    z.tuple([z.enum(['picked', 'carried']), site, uint]),
    z.tuple([z.literal('visited'), site]),
    z.tuple([z.enum(['clear', 'score']), positive]),
    z.tuple([z.literal('not'), predicateSchema]),
    z.tuple([z.enum(['and', 'or']), predicateSchema, predicateSchema], predicateSchema),
  ]),
)

const gateNode = z.strictObject({ section: id, test: predicateSchema, yes: ref, no: ref })
const menuNode = z.strictObject({
  section: id,
  options: z.array(ref).min(2),
  score: z.array(uint).optional(),
})
const terminalNode = z.strictObject({ section: id, marker: positive.nullable() })
const graph = z.strictObject({
  build: positive,
  entries: z.record(scene, site),
  nodes: z.record(ref, z.union([gateNode, menuNode, terminalNode])),
})
export type ReadingGraph = z.infer<typeof graph>
export function successors(node: ReadingGraph['nodes'][string]): string[] {
  return 'test' in node ? [node.yes, node.no] : 'options' in node ? node.options : []
}

const anchor = {
  build: positive,
  date: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/),
  options: z.array(triple).min(2),
  promptOffsets: z.array(uint).nonempty(),
}
const omitted = {
  ...anchor,
  prompt: z.tuple([z.null(), z.null(), z.null()]),
  promptDigests: z.array(hash).nonempty(),
}
const excludedPromptOffsets = z.array(uint).optional()
const anchors = z.record(
  site,
  z.union([
    z.strictObject({ ...anchor, prompt: triple, excludedPromptOffsets }),
    z.strictObject({ ...omitted, promptGap: z.literal('omitted'), excludedPromptOffsets }),
    z.strictObject({
      ...omitted,
      promptGap: z.literal('conditional'),
      promptByPick: z.strictObject({ menu: site, offsets: z.array(uint) }),
    }),
  ]),
)
const editorial = { title: triple, summary: triple, outcome: triple.optional() }
const checkGates = z.array(gate).optional()
const notes = z.record(site, z.strictObject({ ...editorial, options: z.array(triple), checkGates }))
const events = z.strictObject({
  sections: z.record(id, z.strictObject({ ...editorial, entries: z.array(ref).nonempty() })),
  terminals: z.record(
    site,
    z.strictObject({
      title: triple,
      retry: triple,
      checkGates,
      retryBySource: z
        .record(
          ref,
          z.array(
            z.strictObject({
              steps: z.array(pick),
              hint: triple,
              when: predicateSchema.optional(),
            }),
          ),
        )
        .optional(),
    }),
  ),
  events: z.record(
    id,
    z.strictObject({
      title: triple,
      hint: triple,
      menu: site,
      pick: uint,
      guard: z.string().regex(/^seen\d{3}\+\d+:(True|False)$/),
      outcome: triple.optional(),
      relatedEvent: id.optional(),
      visit: site.optional(),
      prior: z.array(pick).optional(),
      exclude: pick.optional(),
    }),
  ),
  routes: z.array(id),
  transitions: z.record(
    ref,
    z.array(
      z.strictObject({
        enter: id.optional(),
        leave: id.optional(),
        miss: z.array(id).optional(),
      }),
    ),
  ),
})
const goals = z.record(
  root,
  z.record(
    site,
    z.strictObject({
      required: z.array(pick),
      witness: z.array(pick),
    }),
  ),
)
const eventGoals = z.record(
  root,
  z.record(
    id,
    z.strictObject({
      exit: site,
      witness: z.array(pick),
      dreamWitness: z.array(pick).optional(),
      requires: z.array(pick).optional(),
      exclude: pick.optional(),
    }),
  ),
)
const opportunities = z.record(site, z.array(z.strictObject({ lose: z.array(id), risk: z.array(id) })))
const diagram = z.strictObject({
  build: positive,
  groups: z.record(ref, z.record(ref, z.array(id))),
  hidden: z.record(id, ref),
})
export type Diagram = z.infer<typeof diagram>
const references = z.strictObject({
  url: z.url(),
  sourceUpdated: z.iso.date(),
  sourceSha256: hash,
  build: positive,
  mapping: text,
  examples: z.array(
    z.strictObject({
      entry: scene,
      history: uint.max(3),
      answers: z.array(z.tuple([scene, uint, uint])),
      exit: z.tuple([scene, uint]),
    }),
  ),
})

const opcode = z.string().regex(/^0x[0-9a-f]+$/)
const pair = z.tuple([uint, uint])
const quad = z.tuple([uint, uint, uint, uint])
const identity = { game: id, build: positive }
const sourceAudit = z.strictObject({
  ...identity,
  sha256: hash,
  compiler: positive,
  sceneOrder: z.array(id),
  auxiliary: z.record(text, z.tuple([uint, hash])),
  declarations: z.record(id, z.tuple([opcode, uint])),
  delimiterRecords: z.record(opcode, uint),
  exitOperands: z.record(site, uint),
  filteredWrites: z.array(z.tuple([opcode, uint, uint])),
  menuFields: z.record(site, quad),
  opcode318: z.record(site, uint),
  operands: z.record(
    opcode,
    z.strictObject({
      count: uint,
      distinctSizes: uint,
      minSize: uint,
      maxSize: uint,
      sha256: hash,
    }),
  ),
  registerNames: z.record(z.string().regex(/^\d+$/), hash),
  stringReferences: uint,
  system: z.strictObject({
    exits: z.array(pair),
    opcodes: z.record(opcode, uint),
    selectors: z.array(quad),
  }),
  unwrittenGuards: z.record(site, pair),
  zeroAssignments: z.array(z.tuple([scene, uint, uint])),
})
const arm = z.string().regex(/^[\w+/.-]+:(True|False)$/)
const verification = z.strictObject({
  ...identity,
  executableWitnesses: positive,
  exits: positive,
  guardArms: positive,
  instructions: positive,
  optionalChoices: uint,
  options: positive,
  requiredChoices: uint,
  eventPlanWitnessIndexes: z.record(root, z.record(id, uint)),
  eventWitnessIndexes: z.record(id, uint),
  exitWitnessIndexes: z.record(site, uint),
  gateWitnessIndexes: z.record(arm, uint),
  goalWitnessIndexes: z.record(root, z.record(site, uint)),
  guardWitnessIndexes: z.record(arm, uint),
  optionWitnessIndexes: z.record(site, z.array(uint)),
})
export const catalogSchema = z.strictObject({
  graph,
  anchors,
  conditions: z.record(gate, triple),
  notes,
  events,
  goals,
  'event-goals': eventGoals,
  opportunities,
  diagram,
  references,
  'source-audit': sourceAudit,
  verification,
})
export type Catalog = z.infer<typeof catalogSchema>

const source = z.strictObject({ scene, offset: uint })
const card = { id, section: id, title: localizedSchema }
export const semanticNodeSchema = z.discriminatedUnion('semanticKind', [
  z.strictObject({
    ...card,
    semanticKind: z.literal('choice-menu'),
    source,
    number: positive,
    date: anchor.date,
    children: z.array(id).min(2),
  }),
  z.strictObject({
    ...card,
    semanticKind: z.literal('choice-option'),
    owner: site,
    source: source.extend({ index: uint }),
    next: ref,
    gain: uint,
  }),
  z.strictObject({
    ...card,
    semanticKind: z.literal('condition'),
    basis: predicateSchema,
    children: z.tuple([id, id]),
  }),
  z.strictObject({
    ...card,
    semanticKind: z.literal('condition-branch'),
    owner: gate,
    passed: z.boolean(),
    next: ref,
  }),
  z.strictObject({
    ...card,
    semanticKind: z.literal('ending'),
    source,
    marker: positive.nullable(),
    achievement: id.optional(),
  }),
  z.strictObject({
    ...card,
    semanticKind: z.literal('event'),
    owner: site,
    source: source.extend({ index: uint }),
    guard: arm,
  }),
])
export type SemanticNode = z.infer<typeof semanticNodeSchema>
