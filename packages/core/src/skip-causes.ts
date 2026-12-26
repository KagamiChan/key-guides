import { z } from 'zod'
import { id, index } from './references.ts'

const atom = z.union([
  z.strictObject({ picked: z.strictObject({ site: id, index }) }),
  z.strictObject({ observed: z.strictObject({ site: id, pass: z.boolean() }) }),
  z.strictObject({ carried: index }),
  z.strictObject({ score: z.strictObject({ minimum: z.int() }) }),
  z.strictObject({ clear: index }),
])
export type Atom = z.infer<typeof atom>
export type Cause = Atom | { not: { child: Cause } } | { any: { children: Cause[] } } | { all: { children: Cause[] } }
export const cause: z.ZodType<Cause> = z.lazy(() =>
  z.union([
    atom,
    z.strictObject({ not: z.strictObject({ child: cause }) }),
    z.strictObject({ any: z.strictObject({ children: z.array(cause).min(1) }) }),
    z.strictObject({ all: z.strictObject({ children: z.array(cause).min(1) }) }),
  ]),
)
export const skipCause = z.strictObject({ target: id, root: index.optional(), when: cause, bypasses: z.array(atom) })
export type SkipCause = z.infer<typeof skipCause>

export type Evidence = {
  root?: number
  picks?: ReadonlyMap<string, number>
  observations?: ReadonlyMap<string, boolean>
  carry?: number
  score?: number
  clears?: ReadonlyMap<number, boolean>
}
type Truth = boolean | undefined
export function evaluate(expr: Cause, state: Evidence): Truth {
  if ('not' in expr) {
    const value = evaluate(expr.not.child, state)
    return value === undefined ? undefined : !value
  }
  if ('all' in expr || 'any' in expr) {
    const all = 'all' in expr
    const values = (all ? expr.all : expr.any).children.map((c) => evaluate(c, state))
    return values.includes(!all) ? !all : values.includes(undefined) ? undefined : all
  }
  if ('picked' in expr) {
    const pick = state.picks?.get(expr.picked.site)
    return pick === undefined ? undefined : pick === expr.picked.index
  }
  if ('observed' in expr) {
    const result = state.observations?.get(expr.observed.site)
    return result === undefined ? undefined : result === expr.observed.pass
  }
  if ('carried' in expr) return state.carry === undefined ? undefined : state.carry === expr.carried
  if ('score' in expr) return state.score === undefined ? undefined : state.score >= expr.score.minimum
  return state.clears?.get(expr.clear)
}

// A bypass is sufficient immediately. Absence alone cannot prove a negated test.
export function explainsSkip(rule: SkipCause, state: Evidence) {
  if (rule.root !== undefined && rule.root !== state.root) return false
  return rule.bypasses.some((b) => evaluate(b, state) === true) || evaluate(rule.when, state) === true
}
