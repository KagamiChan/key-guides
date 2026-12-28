import { isDeepStrictEqual } from 'node:util'
import {
  localize,
  pathNodes,
  type ConditionStep,
  type GuideNode,
  type GuideRef,
  type ReferenceToken,
} from '@key-guides/core'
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
  const visible = new Set(facts.paths.flatMap((path) => path.via.map(([id]) => id)))
  const boundaries = new Map(facts.plannerGraph.rows.map((r) => [r.site, r.children.length ? 'nextMenu' : 'ending']))
  const pending = new Set(stages.keys())
  for (const audit of facts.conditionAudit) {
    const { site, shown, collapse } = audit
    if (!pending.delete(site) || shown !== visible.has(site)) throw Error('Wrong display scope at ' + site)
    const target = fold(site)
    const expected = target === site ? null : { target, dimension: boundaries.get(target) ?? 'checkpoint' }
    if ((shown && collapse) || !isDeepStrictEqual(collapse, expected))
      throw Error('Invalid collapse dimension at ' + site)
    const triggers = facts.events.filter((e) => e.trigger.site === site).map((e) => e.trigger.pass)
    if (!isDeepStrictEqual(triggers, audit.eventArms)) throw Error('Missing arm event at ' + site)
  }
  if (pending.size) throw Error('Missing condition observations')
  const routes = Map.groupBy(facts.paths, (p) => p.pick.join(':'))
  const used = new Set<string>()
  const segments = new Map<string, string>()
  function expand(from: string, rows: number[]) {
    const paths = routes.get(from)!
    const covered = new Set(paths.flatMap((p) => p.rows))
    if (covered.size !== rows.length || rows.some((i) => !covered.has(i))) throw Error('Incomplete display domain')
    for (const path of paths) {
      const ids = pathNodes(path)
      for (const [id, pass] of path.via) {
        const {
          step: { basis, yesPass },
          partition,
        } = stages.get(id)!
        if (basis.kind !== 'priorClear' && basis.kind !== 'picked' && basis.kind !== 'carried')
          throw Error('Invalid question')
        used.add(partition)
        if (!nodes.has(id)) {
          const ref: GuideRef =
            basis.kind === 'priorClear'
              ? { kind: 'exit', id: facts.historyAxes.find((a) => a.id === basis.axis)!.exit }
              : { kind: 'choice', id: basis.menu, index: basis.index }
          add(id, { kind: 'condition', id, partition, ref, label: resolve(ref).label, details: [] })
        }
        const branch = id + ':' + Number(pass)
        if (!nodes.has(branch)) {
          add(id, {
            kind: 'condition_branch',
            condition: id,
            id: branch,
            pass,
            label: localize(() => (pass === yesPass ? '✓' : '−')),
            details: [],
          })
          edges.push({ kind: 'flow', from: id, to: branch, port: Number(pass) })
        }
      }
      for (let i = 0; i < ids.length - 1; i += 2) {
        const source = ids[i],
          to = ids[i + 1]
        if (segments.has(source)) {
          if (segments.get(source) !== to) throw Error('Ambiguous display continuation')
          continue
        }
        segments.set(source, to)
        edges.push({ from: source, to, port: 0, kind: 'flow', ...(i === 0 ? { rows } : {}) })
      }
    }
  }
  const starts = new Map(facts.afterAnswers.map((a) => [a.menu + ':' + a.index, fold(a.at)]))
  const phases = new Map(facts.phaseArms.map((a) => [a.pick.join(':'), a]))
  if (phases.size !== facts.phaseArms.length) throw Error('Duplicate phase')
  const covered = new Set<string>()
  for (const { pick, cases, otherwise } of facts.splits) {
    const option = nodes.get(pick.join(':'))
    if (
      option?.kind !== 'option' ||
      option.details.some((d) => d.source === 'derived' && (d.fact.kind === 'score' || d.fact.kind === 'checkpoint'))
    )
      throw Error('Invalid decision owner')
    const destinations = new Set(edges.filter((e) => e.from === option.id).map((e) => e.to))
    if (!destinations.delete(otherwise) || cases.some((c) => !destinations.delete(c.target)) || destinations.size)
      throw Error('Incomplete decision destinations at ' + option.id)
    for (const c of cases) {
      for (const ref of [...c.picks, ...(c.exclude ? [c.exclude] : [])])
        if (nodes.get(ref.join(':'))?.kind !== 'option') throw Error('Invalid decision reference')
      if (c.minimum === null) continue
      // The displayed score check must actually run on this guard, even when
      // both arms reconverge before the next input.
      const answer = facts.afterAnswers.find((a) => a.menu === pick[0] && a.index === pick[1])!
      let gate = stages.get(answer.at)?.step
      while (gate && gate.yes === gate.no) gate = stages.get(gate.yes)?.step
      const threshold = gate && stages.get(gate.yes)?.step
      if (
        gate?.basis.kind !== 'picked' ||
        c.picks.length !== 1 ||
        gate.basis.menu !== c.picks[0][0] ||
        gate.basis.index !== c.picks[0][1] ||
        threshold?.basis.kind !== 'threshold' ||
        threshold.basis.minimum !== c.minimum
      )
        throw Error('Invalid score guard at ' + option.id)
      covered.add(threshold.site)
    }
    option.details.push({
      ownership: 'condition',
      source: 'derived',
      scope: { kind: 'all' },
      purpose: 'outcome',
      priority: 'rule',
      fact: { kind: 'checkpoint', priority: 'first', cases, otherwise },
    })
  }
  for (const { step } of stages.values())
    if (step.basis.kind === 'threshold' && !covered.has(step.site)) throw Error('Missing checkpoint ' + step.site)
  const original = edges.splice(0)
  for (const [from, group] of Map.groupBy(original, (e) => e.from)) {
    const id = starts.get(from)
    const step = id && material.get(id)
    if (routes.has(from)) {
      expand(
        from,
        group.flatMap((e) => e.rows!),
      )
    } else {
      // A repeated physical gate can lead back to an earlier menu. Explain
      // its phase on this occurrence without creating a chart cycle.
      if (id && step && step.basis.kind === 'phase') {
        const arm = phases.get(from)
        if (
          !arm ||
          arm.stage !== id ||
          arm.firstMenu !== step.no ||
          arm.search !== (step.basis.phase === 'secondSearch') ||
          group.some((e) => (e.to === arm.firstMenu) === arm.later)
        )
          throw Error('Invalid post-answer phase at ' + from)
        phases.delete(from)
        nodes.get(from)!.details.push({
          ownership: 'condition',
          source: 'derived',
          scope: { kind: 'all' },
          purpose: 'outcome',
          priority: 'rule',
          fact: { kind: 'phase', search: arm.search, later: arm.later },
        })
      }
      edges.push(...group)
    }
  }
  if (phases.size) throw Error('Unbound phase')
  return facts.conditions.filter((p) => used.has(p.steps[0].site))
}
