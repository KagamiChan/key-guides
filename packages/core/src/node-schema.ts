import { z } from 'zod'
import { localized } from './language.ts'
import { referenceToken, guideRef, id, index, segments } from './references.ts'
import { pick } from './planner/replay.ts'
import { skipCause } from './skip-causes.ts'

export const outcomeExpression = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('written'), site: id }),
  z.strictObject({ kind: z.literal('observed'), site: id, pass: z.boolean() }),
  z.strictObject({ kind: z.literal('picked'), menu: id, index }),
  z.strictObject({
    kind: z.literal('not'),
    get child(): typeof outcomeExpression {
      return outcomeExpression
    },
  }),
  z.strictObject({
    kind: z.literal('any'),
    get left(): typeof outcomeExpression {
      return outcomeExpression
    },
    get right(): typeof outcomeExpression {
      return outcomeExpression
    },
  }),
])
export type OutcomeExpression = z.infer<typeof outcomeExpression>

export const conditionPartition = z.strictObject({
  scope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('episode'), entry: id }),
    z.strictObject({ kind: z.literal('linked'), entry: id, from: id }),
  ]),
  steps: z
    .array(
      z.strictObject({
        site: id,
        basis: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.enum(['picked', 'carried']), menu: id, index }),
          z.strictObject({ kind: z.literal('outcomes'), expression: outcomeExpression }),
          z.strictObject({ kind: z.literal('threshold'), minimum: index }),
          z.strictObject({ kind: z.literal('priorClear'), axis: id }),
          z.strictObject({ kind: z.literal('phase'), phase: z.enum(['returnVisit', 'secondSearch']) }),
        ]),
        yesPass: z.boolean(),
        yes: id,
        no: id,
      }),
    )
    .min(1),
  outcomes: z.array(id).min(1),
})
export type ConditionPartition = z.infer<typeof conditionPartition>
export type ConditionStep = ConditionPartition['steps'][number]

export const decision = z.strictObject({
  cases: z
    .array(
      z.strictObject({ picks: z.array(pick).min(1), minimum: index.nullable(), exclude: pick.nullable(), target: id }),
    )
    .min(1),
  otherwise: id,
})

const priority = z.enum(['summary', 'path', 'rule', 'hint', 'caution'])
const dimensions = {
  ownership: z.enum(['menu', 'option', 'path', 'condition']),
  purpose: z.enum(['prerequisite', 'outcome', 'advice', 'warning', 'background']),
  scope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('all') }),
    z.strictObject({ kind: z.literal('roots'), roots: z.array(index).min(1) }),
    z.strictObject({ kind: z.literal('rows'), rows: z.array(index).min(1) }),
  ]),
  priority,
}
const detail = z.discriminatedUnion('source', [
  z.strictObject({
    ...dimensions,
    source: z.literal('derived'),
    fact: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('skip'), rule: skipCause }),
      z.strictObject({ kind: z.literal('fork') }),
      z.strictObject({ kind: z.literal('event') }),
      z.strictObject({ kind: z.literal('related'), event: referenceToken }),
      z.strictObject({ kind: z.literal('guidance') }),
      z.strictObject({ kind: z.literal('choice_effect') }),
      z.strictObject({ kind: z.literal('marker'), number: index }),
      z.strictObject({ kind: z.literal('clearWrite') }),
      z.strictObject({ kind: z.literal('score'), delta: z.int() }),
      decision.extend({ kind: z.literal('checkpoint'), priority: z.literal('first') }),
      z.strictObject({ kind: z.literal('phase'), search: z.boolean(), later: z.boolean() }),
      z.strictObject({ kind: z.literal('prompt'), text: localized }),
      z.strictObject({ kind: z.literal('unreachable') }),
    ]),
  }),
  z.strictObject({
    ...dimensions,
    source: z.literal('editorial'),
    visibility: z.enum(['open', 'spoiler']),
    purpose: z.literal('background'),
    content: z.strictObject({ zh: segments, en: segments, ja: segments }),
  }),
])
export type Detail = z.infer<typeof detail>
export const date = z.strictObject({ day: z.int().min(1).max(31), month: z.int().min(1).max(12).optional() })
export const predicate = z.strictObject({
  left: z.strictObject({ register: index }),
  op: z.enum(['==', '!=', '<=']),
  right: z.int(),
})
const base = { id, label: localized, details: z.array(detail) }
export const nodeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...base, kind: z.literal('menu'), date, options: z.array(id).min(1) }),
  z.strictObject({ ...base, kind: z.literal('option'), menu: id, index }),
  z.strictObject({ ...base, kind: z.literal('condition'), partition: id, ref: guideRef }),
  z.strictObject({ ...base, kind: z.literal('condition_branch'), condition: id, pass: z.boolean() }),
  z.strictObject({ ...base, kind: z.literal('ending'), name: id, route: id.optional(), full: localized }),
  z.strictObject({ ...base, kind: z.literal('event'), occurrence: id, full: localized }),
])
export type GuideNode = z.infer<typeof nodeSchema>

export function projectNodeSemantics(node: GuideNode, spoilers = false) {
  const automatic = node.kind === 'condition' || node.kind === 'condition_branch'
  function rank(d: Detail) {
    if (automatic && d.purpose === 'prerequisite') return -1
    return priority.options.indexOf(d.priority)
  }
  const seen = new Set<string>()
  return node.details
    .filter((d) => {
      if (d.source === 'editorial' && d.visibility === 'spoiler' && !spoilers) return false
      const key = JSON.stringify([d.scope, d.source === 'derived' ? d.fact : d.content])
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => rank(a) - rank(b))
}
