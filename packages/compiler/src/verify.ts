import { isDeepStrictEqual as same } from 'node:util'
import { backward, forward, replay, topologicalOrder, type Handoff } from '@key-guides/core'
import type { Facts } from './source.ts'

export function verifyPlanner({ plannerGraph: graph, guidance, terminals, skipCauses }: Facts, handoff?: Handoff) {
  const { rows, roots } = graph
  const { nodes, targets, plans } = guidance
  const order = topologicalOrder(graph)
  const starts = roots.map((root) => forward(graph, root.row))
  if (new Set(starts.flatMap((s) => s.queue)).size !== rows.length || nodes.length !== rows.length)
    throw Error('Planner inventory mismatch')
  const expected = rows.map(() => ({ exits: [] as string[], carry: [] as number[] }))
  let count = 0
  for (const { site } of terminals) {
    const solver = backward(graph, site, order)
    solver.distance.forEach((d, i) => {
      if (Number.isFinite(d)) expected[i].exits.push(site)
    })
    for (const [root, { row }] of roots.entries()) {
      const start = starts[root]
      const end = start.queue.find((i) => rows[i].site === site)
      const plan = solver.plan(row)
      const target = targets.find((t) => t.root === root && plans[t.plan]?.exit === site)
      if (!plan && end === undefined && !target) continue
      if (
        !plan ||
        end === undefined ||
        !same(start.pathTo(end), plan.witness) ||
        replay(graph, root, plan.witness).site !== site ||
        !target ||
        !same(plans[target.plan], plan)
      )
        throw Error('Forward/backward planner disagreement at ' + site)
      count++
    }
  }
  if (count !== targets.length || new Set(targets.map((t) => t.plan)).size !== plans.length) throw Error('Unbound plan')
  // Stopping at the first visit turns entrance necessity into the same path
  // problem as ending guidance. A bypass must hold at every occurrence.
  const occurrences = Map.groupBy(rows, (r) => r.site)
  const scoped = skipCauses.filter((rule) => rule.root !== undefined)
  for (const [target, rules] of Map.groupBy(scoped, (r) => r.target)) {
    const solver = backward(graph, target, order)
    for (const { root, when, bypasses } of rules) {
      const plan = solver.plan(roots[root!].row)
      const needs = plan?.required.map(([site, index]) => ({ picked: { site, index } }))
      if (!needs?.length || !same(when, { not: { child: { all: { children: needs } } } }))
        throw Error('Skip entrance mismatch at ' + target)
      for (const b of bypasses) {
        if (
          !('picked' in b) ||
          !occurrences.get(b.picked.site)?.every((row) => solver.distance[row.children[b.picked.index]] === Infinity)
        )
          throw Error('Skip bypass mismatch at ' + target)
      }
    }
  }
  for (const i of order.reverse()) {
    const { children, site } = rows[i]
    const future = expected[i]
    if (site === handoff?.source) future.carry = [Number(graph.heard.includes(i))]
    else future.carry = [...new Set(children.flatMap((j) => expected[j].carry))].sort()
    const choices = children.map((j) => {
      const exits = expected[j].exits
      return {
        excludes: future.exits.filter((s) => !exits.includes(s)),
        routes: guidance.groups
          .filter(
            (g) =>
              future.exits.some((s) => !g.exits.includes(s)) && exits.length && exits.every((s) => g.exits.includes(s)),
          )
          .map((g) => g.id),
        commitsTo: future.exits.length > 1 && exits.length === 1 ? exits[0] : null,
      }
    })
    const differs = (key: 'exits' | 'carry') =>
      children.some((j) => !same(expected[j][key], expected[children[0]][key]))
    const changes = { exits: differs('exits'), carry: differs('carry') }
    if (!same(nodes[i].reachable, future) || !same(nodes[i].choices, choices) || !same(nodes[i].changes, changes))
      throw Error('Planner outcome mismatch at row ' + i)
  }
}
