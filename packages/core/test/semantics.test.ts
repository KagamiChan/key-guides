import { test, expect } from 'vitest'
import {
  evaluate,
  explainSkip,
  localize,
  parseSelectTemplate,
  projectNodeSemantics,
  type Detail,
  type GuideNode,
  type SkipCause,
} from '../src/index.ts'

test('a negated requirement needs evidence and bypasses remain root-scoped', () => {
  const rule: SkipCause = {
    strength: 'entranceNecessary',
    entranceSufficient: false,
    root: 1,
    target: 'next',
    when: {
      not: {
        child: { all: { children: [{ picked: { site: 'a', index: 0 } }, { observed: { site: 'b', pass: false } }] } },
      },
    },
    bypasses: [{ picked: { site: 'x', index: 1 } }],
  }
  expect(evaluate(rule.when, { picks: new Map([['a', 0]]) })).toBeUndefined()
  expect(evaluate(rule.when, { picks: new Map([['a', 1]]) })).toBe(true)
  const links = explainSkip(rule, (ref) => ({ ref, section: 's', label: localize(() => ref.id) }), 'en')
  expect(links.when.filter((s) => typeof s !== 'string').map((t) => t.ref)).toEqual([
    { kind: 'choice', id: 'a', index: 0 },
    { kind: 'condition', id: 'b' },
  ])
})
test('translation can reorder chips with identical labels across sections', () => {
  const parsed = parseSelectTemplate(
    {
      text: { en: '{0} {1}', ja: '{1}{0}', zh: '{0}{1}' },
      refs: [
        { kind: 'menu', id: 'one' },
        { kind: 'menu', id: 'two' },
      ],
    },
    (ref) => ({ ref, section: ref.id, label: localize(() => 'A') }),
    (s) => s,
    [],
  )
  expect(parsed.ja[0]).toMatchObject({ ref: { id: 'two' }, label: { ja: 'two・A' } })
  expect(parsed.en[0]).toMatchObject({ label: { en: 'one · A' } })
})
test('rules keep their reading position, while automatic checks precede results', () => {
  const rule: Detail = {
    source: 'derived',
    scope: { kind: 'all' },
    ownership: 'condition',
    purpose: 'prerequisite',
    priority: 'rule',
    fact: {
      kind: 'skip',
      rule: {
        strength: 'entranceNecessary',
        entranceSufficient: false,
        target: 'a',
        when: { picked: { site: 'prior', index: 1 } },
        bypasses: [],
      },
    },
  }
  const path: Detail = { ...rule, priority: 'path', purpose: 'outcome', fact: { kind: 'marker', number: 1 } }
  const score: Detail = { ...path, priority: 'rule', fact: { kind: 'score', delta: 1 } }
  const base = { id: 'a', label: localize(() => 'a'), details: [path, rule, score, path] }
  const gate: GuideNode = { ...base, kind: 'condition_branch', condition: 'b', pass: true }
  expect(projectNodeSemantics(gate)).toEqual([rule, path, score])
  expect(projectNodeSemantics({ ...base, kind: 'option', menu: 'm', index: 0 })).toEqual([path, rule, score])
})
