import type { PlannerArtifact } from './publication.ts'
import type { PickStep } from './planner/replay.ts'
import { eventMonitor } from './planner/events.ts'
import type { GuideNode } from './node-schema.ts'
import type { GuideRef } from './references.ts'
import type { Cause, SkipCause } from './skip-causes.ts'
import type { LangKey } from './language.ts'

const operators = {
  zh: { not: '不满足', all: '且', any: '或' },
  en: { not: 'Not ', all: ' and ', any: ' or ' },
  ja: { not: '次の条件を満たさない', all: 'かつ', any: 'または' },
}

// Keep the full proposition, including negation and root scope. Resolve labels
// only when reading the explanation, so the publication needs no phrase copies.
export function explainSkip<T>(rule: SkipCause, resolve: (ref: GuideRef) => T, lang: LangKey) {
  const words = operators[lang]
  const [open, close] = lang === 'en' ? ['(', ')'] : ['（', '）']
  function expression(c: Cause): (string | T)[] {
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
    return [...(c.observed.pass ? [] : [words.not]), resolve({ kind: 'condition', id: c.observed.site })]
  }
  const child = 'not' in rule.when && rule.when.not.child
  const arm = child && 'any' in child && child.any.children.length === 1 && child.any.children[0]
  const opposite = rule.bypasses[0]
  if (
    arm &&
    'observed' in arm &&
    rule.bypasses.length === 1 &&
    'observed' in opposite &&
    opposite.observed.site === arm.observed.site &&
    opposite.observed.pass !== arm.observed.pass
  )
    return { root: rule.root, target: rule.target, when: expression(opposite), bypasses: [] }
  return { root: rule.root, target: rule.target, when: expression(rule.when), bypasses: rule.bypasses.map(expression) }
}

export function entryRequirements(p: PlannerArtifact, goal: string, root?: number) {
  const bits = p.guidance.requiredBits[goal] ?? p.events.find((e) => e.id === goal)?.requiredBits
  return p.historyAxes.filter((a) => bits?.includes(a.bit) && (root === undefined || !a.roots.includes(root)))
}

export function endingStep(p: PlannerArtifact, row: number, goal: string, index: number, required: PickStep[]) {
  const { site, children } = p.graph.rows[row]
  const { changes } = p.guidance.nodes[row]
  const survives = (i: number) => p.guidance.nodes[i].reachable.exits.includes(goal)
  if (!survives(children[index])) return 'trap'
  if (required.some(([s, j]) => s === site && j === index)) return 'required'
  if (!children.some((child, j) => j !== index && survives(child))) return 'forced'
  return changes.exits || changes.carry ? 'sample' : 'equivalent'
}

export function suffixPlan(p: PlannerArtifact, root: number, row: number, exit: string) {
  const { guidance, graph } = p
  const target = guidance.targets.find((t) => t.root === root && guidance.plans[t.plan].exit === exit)
  if (!target || !guidance.nodes[row].reachable.exits.includes(exit)) return
  const { required } = guidance.plans[target.plan]
  const witness: PickStep[] = []
  while (graph.rows[row].children.length) {
    const { site, children } = graph.rows[row]
    const node = guidance.nodes[row]
    const j = node.next[node.reachable.exits.indexOf(exit)]
    witness.push([site, j])
    row = children[j]
  }
  return { exit, witness, required }
}

export function endingGuidance(p: PlannerArtifact, exit: string) {
  const { guidance, graph } = p
  return guidance.targets.flatMap(({ root, plan }) => {
    const path = guidance.plans[plan]
    if (path.exit !== exit) return []
    let row = graph.roots[root].row
    const steps = path.witness.map(([id, index]) => {
      const status = endingStep(p, row, exit, index, path.required)
      row = graph.rows[row].children[index]
      return { ref: { kind: 'choice', id, index }, status } as const
    })
    return [{ root, steps }]
  })
}

type Confirmed = { root: number; picks: PickStep[] }
type Chance = { step: number; menu: string; pick: number; alternative: number; beforeLink: boolean }

// Replay only confirmed prefixes. Event derivatives must survive a handoff
// even when the exit graph merges different DREAM answers.
export function recovery(p: PlannerArtifact, goal: string, run: Confirmed & { linked?: Confirmed }) {
  const event = p.events.find((e) => e.id === goal)
  const monitor = event && eventMonitor(p.graph, event, p.handoff)
  const start = monitor && run.linked ? run.linked : run
  let state = monitor?.start(start.root)
  let save: Chance | undefined
  for (const part of start === run ? [run] : [start, run]) {
    if (part !== start) state = monitor!.transfer(state!)!
    let row = p.graph.roots[part.root].row
    for (const [step, [menu, pick]] of part.picks.entries()) {
      const current = p.graph.rows[row]
      if (current.site !== menu || current.children[pick] === undefined) throw Error('Invalid recovery prefix')
      const survives = (j: number) =>
        monitor
          ? !!monitor.plan(monitor.answer(state!, j))
          : p.guidance.nodes[current.children[j]].reachable.exits.includes(goal)
      const alternative = current.children.findIndex((_, j) => j !== pick && survives(j))
      if (alternative !== -1) {
        const chance = { step, menu, pick, alternative, beforeLink: part !== run }
        if (
          p.saves.some(
            (s) =>
              s.menu === menu &&
              s.rows.includes(row) &&
              (s.kind === 'resume'
                ? s.exits.includes(goal)
                : s.kind === 'events'
                  ? s.comparisons.some((c) => c.row === row && c.outcomes[alternative].includes(goal))
                  : true),
          )
        )
          save = chance
        if (!survives(pick)) return { loss: chance, save }
      }
      if (monitor) state = monitor.answer(state!, pick)
      row = current.children[pick]
    }
  }
}

export function saveGuidance(
  { saves, graph, guidance }: PlannerArtifact,
  menu: Extract<GuideNode, { kind: 'menu' }>,
  row: number,
) {
  const save = saves.find((s) => s.menu === menu.id)
  if (!save?.rows.includes(row)) throw Error('Ineligible save occurrence')
  if (save.kind !== 'compare') throw Error('Expected an exit or carry comparison')
  const { changes } = guidance.nodes[row]
  const choices = graph.rows[row].children.map((child, index) => ({
    ref: { kind: 'choice' as const, id: menu.id, index },
    option: menu.options[index],
    outcomes: guidance.nodes[child].reachable,
  }))
  return { date: menu.date, changes, choices }
}
