import { z } from 'zod'
import { id, index } from './references.ts'

const atom = z.union([
  z.strictObject({ picked: z.strictObject({ site: id, index }) }),
  z.strictObject({ observed: z.strictObject({ site: id, pass: z.boolean() }) }),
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
const entrance = z.strictObject({
  target: id,
  when: cause,
  bypasses: z.array(atom),
  strength: z.literal('entranceNecessary'),
})
export const skipCause = entrance.extend({ root: index.optional(), entranceSufficient: z.boolean() })
export const gateCut = entrance.extend({ overlapRoots: z.array(index) })
export const certifiedEntrance = z.union([skipCause.extend({ root: index }), gateCut])
export type SkipCause = z.infer<typeof skipCause>

export type Evidence = {
  picks?: ReadonlyMap<string, number>
  observations?: ReadonlyMap<string, boolean>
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
  const result = state.observations?.get(expr.observed.site)
  return result === undefined ? undefined : result === expr.observed.pass
}
