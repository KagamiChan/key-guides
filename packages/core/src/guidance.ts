import type { PlannerArtifact } from './publication.ts'
import type { GuideNode } from './node-schema.ts'
import type { GuideRef, ReferenceToken, Segment } from './references.ts'
import type { Cause, SkipCause } from './skip-causes.ts'
import type { LangKey } from './language.ts'

const operators = {
  zh: { not: '不满足', all: '且', any: '或', carry: '继承记录', score: '分数' },
  en: { not: 'Not ', all: ' and ', any: ' or ', carry: 'Carry history', score: 'Score' },
  ja: { not: '次の条件を満たさない', all: 'かつ', any: 'または', carry: '引き継ぎ履歴', score: '得点' },
}

// Keep the full proposition, including negation and root scope. Resolve labels
// only when reading the explanation, so the publication needs no phrase copies.
export function explainSkip(rule: SkipCause, resolve: (ref: GuideRef) => ReferenceToken, lang: LangKey) {
  const words = operators[lang]
  const [open, close] = lang === 'en' ? ['(', ')'] : ['（', '）']
  function expression(c: Cause): Segment[] {
    if ('not' in c) return [words.not, open, ...expression(c.not.child), close]
    if ('all' in c || 'any' in c) {
      const all = 'all' in c
      const children = (all ? c.all : c.any).children
      return children.flatMap((child, i) => [
        ...(i ? [all ? words.all : words.any] : []),
        ...('all' in child || 'any' in child ? [open, ...expression(child), close] : expression(child)),
      ])
    }
    if ('picked' in c) return [resolve({ kind: 'choice', id: c.picked.site, index: c.picked.index })]
    if ('observed' in c)
      return [...(c.observed.pass ? [] : [words.not]), resolve({ kind: 'condition', id: c.observed.site })]
    if ('carried' in c) return [words.carry + ' = ' + c.carried]
    if ('clear' in c) return ['R' + c.clear + ' = 1']
    return [words.score + ' ≥ ' + c.score.minimum]
  }
  return { root: rule.root, target: rule.target, when: expression(rule.when), bypasses: rule.bypasses.map(expression) }
}

export function endingGuidance({ guidance }: PlannerArtifact, exit: string) {
  return guidance.targets.flatMap(({ root, plan }) => {
    const path = guidance.plans[plan]
    if (path.exit !== exit) return []
    const steps = path.witness.map(([id, index]) => ({
      ref: { kind: 'choice' as const, id, index },
      required: path.required.some(([site, pick]) => id === site && index === pick),
    }))
    return [{ root, steps }]
  })
}

export function saveGuidance(
  { saves, graph, guidance }: PlannerArtifact,
  menu: Extract<GuideNode, { kind: 'menu' }>,
  row: number,
) {
  const save = saves.find((s) => s.menu === menu.id)
  if (!save?.rows.includes(row)) throw Error('Ineligible save occurrence')
  const effect = guidance.nodes[row].effect!
  const choices = graph.rows[row].children.map((child, index) => ({
    ref: { kind: 'choice' as const, id: menu.id, index },
    option: menu.options[index],
    outcomes: guidance.nodes[child].reachable,
  }))
  return { date: menu.date, effect, choices }
}
