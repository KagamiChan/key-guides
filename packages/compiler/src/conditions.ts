import { localize, type ConditionStep, type GuideNode, type GuideRef, type ReferenceToken } from '@key-guides/core'
import type { Facts } from './source.ts'
import type { Edge } from './layout.ts'

export function insertConditions(
  facts: Facts,
  nodes: Map<string, GuideNode>,
  edges: Edge[],
  add: (site: string, node: GuideNode) => GuideNode,
  resolve: (ref: GuideRef) => ReferenceToken,
) {
  const stages = new Map(
    facts.conditions.flatMap((p) => p.steps.map((step) => [step.site, { step, partition: p.steps[0].site }] as const)),
  )
  // Collapse a test only when both certified continuations first arrive
  // at the same observable checkpoint. Keep the original steps in the certificate.
  const next = new Map<string, string>()
  const material = new Map<string, ConditionStep>()
  function fold(id: string): string {
    const raw = stages.get(id)?.step
    if (!raw) return id
    if (next.has(id)) return next.get(id)!
    const yes = fold(raw.yes),
      no = fold(raw.no)
    const target = yes === no ? yes : id
    if (yes !== no) material.set(id, { ...raw, yes, no })
    next.set(id, target)
    return target
  }
  const complete = new Map<string, boolean>()
  function expandable(id: string): boolean {
    if (complete.has(id)) return complete.get(id)!
    const step = material.get(id)
    const result = step
      ? !['phase', 'threshold', 'outcomes'].includes(step.basis.kind) && expandable(step.yes) && expandable(step.no)
      : nodes.has(id)
    complete.set(id, result)
    return result
  }
  const used = new Set<string>()
  function expand(id: string) {
    if (nodes.has(id)) return
    const { basis, yesPass, yes, no } = material.get(id)!
    const partition = stages.get(id)!.partition
    used.add(partition)
    if (basis.kind === 'phase' || basis.kind === 'threshold' || basis.kind === 'outcomes')
      throw Error('Unrenderable checkpoint')
    const ref: GuideRef =
      basis.kind === 'priorClear'
        ? { kind: 'exit', id: facts.historyAxes.find((a) => a.id === basis.axis)!.exit }
        : { kind: 'choice', id: basis.menu, index: basis.index }
    const label = resolve(ref).label
    add(id, { kind: 'condition', id, partition, ref, label, details: [] })
    for (const pass of [yesPass, !yesPass]) {
      const to = pass === yesPass ? yes : no
      const branch = id + ':' + Number(pass)
      add(id, {
        kind: 'condition_branch',
        condition: id,
        id: branch,
        pass,
        label: localize(() => (pass === yesPass ? '✓' : '−')),
        details: [],
      })
      edges.push(
        { kind: 'flow', from: id, to: branch, port: Number(pass) },
        { kind: 'flow', from: branch, to, port: 0 },
      )
      expand(to)
    }
  }
  const starts = new Map(facts.afterAnswers.map((a) => [a.menu + ':' + a.index, fold(a.at)]))
  // Preserve the preceding short circuit and the following test. Never
  // replace a history-dependent edge by a threshold alone.
  const covered = new Set<string>()
  for (const { menu, index, at } of facts.afterAnswers) {
    const from = menu + ':' + index
    let gate = stages.get(at)?.step
    while (gate && gate.yes === gate.no) gate = stages.get(gate.yes)?.step
    if (gate?.basis.kind !== 'picked') continue
    const threshold = stages.get(gate.yes)?.step
    if (threshold?.basis.kind !== 'threshold') continue
    const later = stages.get(threshold.yes)?.step
    const then =
      threshold.yes !== threshold.no && later?.basis.kind === 'picked'
        ? later.basis.menu + ':' + later.basis.index
        : undefined
    const node = nodes.get(from)!
    if (node.kind !== 'option' || node.details.some((d) => d.source === 'derived' && d.fact.kind === 'score'))
      throw Error('Score changed at checkpoint')
    node.details.push({
      ownership: 'condition',
      source: 'derived',
      scope: { kind: 'all' },
      purpose: 'outcome',
      priority: 'rule',
      fact: {
        kind: 'checkpoint',
        when: gate.basis.menu + ':' + gate.basis.index,
        minimum: threshold.basis.minimum,
        then,
      },
    })
    covered.add(threshold.site)
  }
  for (const { step } of stages.values())
    if (step.basis.kind === 'threshold' && !covered.has(step.site)) throw Error('Missing checkpoint ' + step.site)
  const original = edges.splice(0)
  for (const [from, group] of Map.groupBy(original, (e) => e.from)) {
    const id = starts.get(from)
    const step = id && material.get(id)
    if (id && step && expandable(id)) {
      expand(id)
      edges.push({ from, to: id, port: 0, kind: 'flow', rows: group.flatMap((e) => e.rows!) })
    } else {
      // A repeated physical gate can lead back to an earlier menu. Explain
      // its phase on this occurrence without creating a chart cycle.
      if (id && step && step.basis.kind === 'phase') {
        const partition = stages.get(id)!.partition
        used.add(partition)
        nodes.get(from)!.details.push({
          ownership: 'condition',
          source: 'derived',
          scope: { kind: 'all' },
          purpose: 'outcome',
          priority: 'rule',
          fact: { kind: 'phase', partition },
        })
      }
      edges.push(...group)
    }
  }
  return facts.conditions.filter((p) => used.has(p.steps[0].site))
}
