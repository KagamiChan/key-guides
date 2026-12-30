import { localize, pathNodes, type GuideNode, type GuideRef, type ReferenceToken } from '@key-guides/core'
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
  const phases = new Map(facts.phaseArms.map((a) => [a.pick.join(':'), a]))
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
  const original = edges.splice(0)
  for (const [from, group] of Map.groupBy(original, (e) => e.from)) {
    if (routes.has(from)) {
      expand(
        from,
        group.flatMap((e) => e.rows!),
      )
    } else {
      // A repeated physical gate can lead back to an earlier menu. Explain
      // its phase on this occurrence without creating a chart cycle.
      const arm = phases.get(from)
      if (arm) {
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
  return facts.conditions.filter((p) => used.has(p.steps[0].site))
}
