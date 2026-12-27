import { isDeepStrictEqual as same } from 'node:util'
import { eventMonitor, backward, forward, replay, topologicalOrder } from '@key-guides/core'
import type { Facts } from './source.ts'

export function verifyPlanner({
  plannerGraph: graph,
  guidance,
  terminals,
  skipCauses,
  historyAxes,
  events,
  handoff: link,
}: Facts) {
  const handoff = link ?? undefined
  const { rows, roots } = graph
  const { nodes, targets, plans } = guidance
  const order = topologicalOrder(graph)
  const starts = roots.map((root) => forward(graph, root.row))
  if (new Set(starts.flatMap((s) => s.queue)).size !== rows.length || nodes.length !== rows.length)
    throw Error('Planner inventory mismatch')
  const expected = rows.map(() => ({ exits: [] as string[], carry: [] as number[] }))
  function verifyBits(id: string, bits: number[], origins: number[], live: number[]) {
    const expected = historyAxes.filter((a) => live.every((i) => a.roots.includes(i)))
    if (
      !live.length ||
      !same(
        bits,
        expected.map((a) => a.bit),
      ) ||
      !same(
        live,
        origins.filter((i) => expected.every((a) => a.roots.includes(i))),
      )
    )
      throw Error('Incorrect entry requirements for ' + id)
  }
  for (const event of events) {
    const monitor = eventMonitor(graph, event, handoff)
    verifyBits(
      event.id,
      event.requiredBits,
      monitor.origins,
      monitor.origins.filter((i) => monitor.plan(monitor.start(i))),
    )
  }
  if (Object.keys(guidance.requiredBits).length !== terminals.length) throw Error('Incorrect entry inventory')
  let count = 0
  for (const { site } of terminals) {
    const solver = backward(graph, site, order)
    const live = roots.flatMap((r, i) => (Number.isFinite(solver.distance[r.row]) ? [i] : []))
    verifyBits(
      site,
      guidance.requiredBits[site],
      roots.flatMap((r, i) => (r.scene === roots[live[0]].scene ? [i] : [])),
      live,
    )
    solver.distance.forEach((d, i) => {
      if (
        d > 0 &&
        Number.isFinite(d) &&
        nodes[i].next[expected[i].exits.length] !== rows[i].children.findIndex((j) => solver.distance[j] + 1 === d)
      )
        throw Error('Invalid continuation at row ' + i)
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
    if (
      nodes[i].next.length !== (children.length ? future.exits.length : 0) ||
      !same(nodes[i].reachable, future) ||
      !same(nodes[i].choices, choices) ||
      !same(nodes[i].changes, changes)
    )
      throw Error('Planner outcome mismatch at row ' + i)
  }
}
