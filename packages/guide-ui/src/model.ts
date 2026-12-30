import {
  LANG_KEY,
  choiceLabel,
  visibleLabel,
  speakerName,
  localeSeparator,
  nodeReference,
  projectNodeSemantics,
  qualifyCommentLinks,
  referenceId,
  endingGuidance,
  entryRequirements,
  saveGuidance,
  saveEligible,
  pathNodes,
  quantify,
  type Lang,
  type GuideNode,
  type PlannerArtifact,
  type PublicationManifest,
  type SectionArtifact,
  type Segment,
  type Detail,
  type ReferenceToken,
  type GuideRef,
  type PickStep,
  forward,
  evaluate,
} from '@key-guides/core'
import type { RunScope } from './progress.ts'
import { m, skipExplanation } from '@key-guides/web-kit/i18n'

export type Status = 'required' | 'forced' | 'sample' | 'equivalent' | 'trap' | 'risk' | 'viable'
export type Link = { id?: string; section: string; label: string; status?: Status }
export type Line = (string | Link)[]
export const kindLabel = (kind: GuideNode['kind'], locale: Lang) => m[`ui_${kind}`]({}, { locale })
export function createGuide(
  manifest: PublicationManifest,
  sections: SectionArtifact[],
  locale: Lang,
  spoilers = false,
  planner?: PlannerArtifact,
  status: ReadonlyMap<string, Status> = new Map(),
  scope?: RunScope,
) {
  const key = LANG_KEY[locale]
  const nodes = new Map(sections.flatMap((s) => s.nodes.map((n) => [n.id, n] as const)))
  const sep = localeSeparator(locale)
  const titles = new Map(manifest.sections.map((s) => [s.id, s.label[key]]))
  const resolve = (ref: GuideRef) => nodeReference(ref, nodes, (id) => manifest.owners[id])
  const stages = new Map(
    sections.flatMap((s) =>
      s.partitions.flatMap((p) =>
        p.steps.map((step, i) => [step.site, { step, index: i + 1, count: p.steps.length }] as const),
      ),
    ),
  )
  function question(n: Extract<GuideNode, { kind: 'condition' }>): Line {
    const { basis } = stages.get(n.id)!.step
    const subject = token({ ref: n.ref, label: n.label, section: manifest.owners[referenceId(n.ref)] })
    const marker = '\uFFFC'
    const template =
      basis.kind === 'priorClear'
        ? m.ui_prior_clear({ ending: marker }, { locale })
        : (basis.kind === 'carried' ? m.ui_dream_pick : m.ui_picked)({ choice: marker }, { locale })
    const [before, after] = template.split(marker)
    return [before, subject, after]
  }
  function label(id: string) {
    const node = nodes.get(id)!
    if (node.kind === 'option') return choiceLabel(node, key)
    if (node.kind === 'condition')
      return question(node)
        .map((p) => (typeof p === 'string' ? p : p.label))
        .join('')
    if (node.kind === 'condition_branch')
      return (node.pass === stages.get(node.condition)!.step.yesPass ? m.ui_yes : m.ui_no)({}, { locale })
    return visibleLabel(node, spoilers)[key]
  }
  function link(id: string): Link {
    const node = nodes.get(id)
    const section = manifest.owners[id]
    if (!node) return { section, id, label: titles.get(section)! }
    const title =
      node.kind === 'option' ? resolve({ kind: 'choice', id: node.menu, index: node.index }).label[key] : label(id)
    return { id, section, label: title, status: status.get(id) }
  }
  function token(t: ReferenceToken): Link {
    if (t.ref.kind === 'section' || t.ref.kind === 'route') return { section: t.section, label: t.label[key] }
    const id = referenceId(t.ref)
    return {
      id,
      section: t.section,
      label: visibleLabel(t, spoilers)[key],
      status: status.get(id),
    }
  }
  function segments(parts: Segment[]): Line {
    const tokens = qualifyCommentLinks(
      parts.filter((p) => typeof p !== 'string'),
      key,
      (id) => titles.get(id)!,
    )
    let index = 0
    return parts.map((p) => (typeof p === 'string' ? p : token(tokens[index++])))
  }
  function href(item: Link) {
    return '/' + key + '/guide/' + item.section + (item.id ? '#' + encodeURIComponent(item.id) : '')
  }
  const trees = new Map<number, ReturnType<typeof forward>>()
  function tree(root: number) {
    if (!trees.has(root)) trees.set(root, forward(planner!.graph, planner!.graph.roots[root].row))
    return trees.get(root)!
  }
  const future = planner && scope ? forward(planner.graph, scope.rows) : undefined
  function applicable(menu: string, rows: number[]) {
    if (!scope || !planner) return rows
    const here = scope.rows.filter((i) => planner.graph.rows[i].site === menu)
    if (here.length) return rows.filter((i) => here.includes(i))
    const previous = scope.past?.get(menu)
    if (previous) return rows.filter((i) => previous.includes(i))
    return rows.filter(future!.has)
  }
  function eligible(save: PlannerArtifact['saves'][number], goal = scope?.goal) {
    const rows = applicable(save.menu, save.rows).filter((i) => !future || future.has(i))
    if (
      save.kind === 'events' &&
      scope &&
      planner?.graph.roots[scope.root].scene === planner?.handoff?.scene &&
      !scope.linked
    )
      return []
    return rows.filter((i) => saveEligible(planner!, save, i, goal))
  }
  const projected = new Map<SectionArtifact, ReturnType<typeof projectEdges>>()
  function edges(section: SectionArtifact) {
    if (!projected.has(section)) projected.set(section, projectEdges(section))
    return projected.get(section)!
  }
  // As in Display.advance, retain only picks read by this path. Joining
  // on the row alone would mix distinct callers of the same question.
  function compatible(path: PlannerArtifact['paths'][number], live: number[], run: RunScope, p: PlannerArtifact) {
    const watch = new Map<string, bigint>()
    let expected = 0n
    for (const [id, pass] of path.via) {
      const { basis, yesPass } = stages.get(id)!.step
      const yes = pass === yesPass
      if (basis.kind === 'priorClear') {
        if (p.historyAxes.find((a) => a.id === basis.axis)!.roots.includes(run.root) !== yes) return false
      } else if ('menu' in basis) {
        const key = basis.menu + ':' + basis.index
        const bit = watch.get(key) ?? 1n << BigInt(watch.size)
        watch.set(key, bit)
        if (yes) expected |= bit
      }
    }
    const remember = (m: bigint, [site, j]: PickStep) => m | (watch.get(site + ':' + j) ?? 0n)
    const past = run.past?.has(path.pick[0])
    const picks = past
      ? run.picks.slice(
          0,
          run.picks.findIndex(([site]) => site === path.pick[0]),
        )
      : run.picks
    const known = remember(picks.reduce(remember, 0n), path.pick)
    if (past || !watch.size) return known === expected

    function explore(accept: (row: number, memory: bigint) => boolean) {
      const seen = new Map<number, Set<bigint>>()
      function visit(row: number, memory: bigint): boolean {
        if ((memory & expected) !== memory || seen.get(row)?.has(memory)) return false
        if (accept(row, memory)) return true
        if (!seen.has(row)) seen.set(row, new Set())
        seen.get(row)!.add(memory)
        const { site, children } = p.graph.rows[row]
        return children.some((child, j) => visit(child, remember(memory, [site, j])))
      }
      return visit
    }
    const targets = new Set(live)
    const preview = explore((row, memory) => targets.has(row) && memory === expected)
    if (run.confirmed) return run.rows.some((row) => preview(row, known))
    // Only these joins survived the supplied suffix and observation. Each
    // origin has a deterministic destination but may have many memories.
    const gap = run.gap ?? {
      start: p.graph.roots[run.root].row,
      positions: run.rows.map((row) => ({ origin: row, row })),
    }
    const joins = new Map(gap.positions.map(({ origin, row }) => [origin, row]))
    return explore((i, memory) => joins.has(i) && preview(joins.get(i)!, memory))(gap.start, known)
  }
  function projectEdges(section: SectionArtifact) {
    const visible = [...section.edges, ...section.links].filter((e) => {
      const n = nodes.get(e.from)
      return !e.rows?.length || n?.kind !== 'option' || applicable(n.menu, e.rows).length
    })
    const bySource = Map.groupBy(
      visible.filter((e) => !('kind' in e) || e.kind === 'flow'),
      (e) => e.from,
    )
    const walked = new Set<string>()
    const restricted = new Set<string>()
    const allowed = new Set<string>()
    if (scope && planner) {
      for (const path of planner.paths) {
        if (manifest.owners[path.pick[0]] !== section.id) continue
        const ids = pathNodes(path)
        const menu = path.pick[0]
        const live = applicable(menu, path.rows)
        const past = scope.past?.has(menu)
        const answered = scope.picks.findIndex(([site]) => site === menu)
        const matches = live.length > 0 && compatible(path, live, scope, planner)
        const played =
          matches &&
          past &&
          scope.picks[answered]?.[1] === path.pick[1] &&
          scope.past!.get(menu)!.some((i) => path.rows.includes(i))
        if (played) for (let i = 0; i < ids.length - 1; i++) walked.add(ids[i] + '>' + ids[i + 1])
        for (let i = 1; i < ids.length - 1; i++) {
          restricted.add(ids[i])
          if (matches) allowed.add(ids[i] + '>' + ids[i + 1])
        }
      }
    }
    return visible
      .filter((e) => !restricted.has(e.from) || allowed.has(e.from + '>' + e.to))
      .map((edge) => ({
        edge,
        walked: walked.has(edge.from + '>' + edge.to),
        conditional: !!edge.rows?.length && (bySource.get(edge.from)?.length ?? 0) > 1,
      }))
  }
  return {
    manifest,
    sections,
    locale,
    key,
    spoilers,
    planner,
    status,
    scope,
    tree,
    applicable,
    eligible,
    future,
    edges,
    nodes,
    sep,
    achievement(index: number) {
      const a = manifest.achievements[index]
      return (
        m.ui_achievement({ number: index + 1 }, { locale }) +
        sep +
        (a.hidden && !spoilers ? m.ui_hidden({}, { locale }) : a.title[key])
      )
    },
    titles,
    stages,
    question,
    label,
    link,
    resolve,
    segments,
    token,
    href,
  }
}
export type Guide = ReturnType<typeof createGuide>

export function entryNote(g: Guide, section?: string): Line {
  const { entry } = g.manifest
  const opts = { locale: g.locale }
  if (entry.kind === 'history')
    return [
      m.ui_history_scope({}, opts),
      ' ',
      ...entry.sources.flatMap((ref, i) => (i ? [g.sep, g.token(ref)] : [g.token(ref)])),
    ]
  const note: Line = [m.ui_entry_scope({}, opts)]
  for (const rule of g.manifest.chapterUnlocks) {
    if (section && section !== rule.section) continue
    note.push(
      ' ',
      m.ui_chapter_requires({ chapter: g.titles.get(rule.section)! }, opts),
      ' ',
      ...rule.sources.flatMap((ref, i) => (i ? [g.sep, g.token(ref)] : [g.token(ref)])),
    )
  }
  if (section === entry.section)
    note.push(
      ' ',
      m.ui_linked_goals({}, opts),
      ' ',
      g.token(entry.source),
      g.sep,
      m.ui_carry_question({}, opts),
      ' ',
      g.token(entry.menu),
    )
  return note
}

export function achievementNote(g: Guide) {
  return m.ui_marker_scope(
    { marked: g.manifest.markedExits, total: g.manifest.exits.length, ...g.manifest.gallery },
    { locale: g.locale },
  )
}

export function rootTitle(g: Guide, root: number) {
  const { planner: p, locale } = g
  const title = m.ui_root_label({ root: root + 1 }, { locale })
  if (!p || !p.graph.roots[root]) return title
  const start = p.graph.roots[root]
  const section = g.manifest.owners[p.graph.rows[start.row].site]
  const bits = p.historyAxes.map(
    ({ exit, roots }) => (roots.includes(root) ? m.ui_cleared : m.ui_uncleared)({}, { locale }) + ' ' + g.label(exit),
  )
  if (start.scene === p.handoff?.scene) bits.push(carryLabel(g, start.history))
  return [g.titles.get(section), ...bits].join(g.sep)
}

function carryLabel(g: Guide, history: number) {
  return (
    m.ui_carry({}, { locale: g.locale }) + g.sep + (history ? m.ui_carried : m.ui_not_carried)({}, { locale: g.locale })
  )
}

export type Example = { title: string; starts: string; steps: Link[] }

// Consequences and destinations can share a witness. Give the same
// prefix and start scope one letter throughout the node.
function example(g: Guide, rows: number[], examples: Example[]) {
  const opts = { locale: g.locale }
  const roots =
    g.planner?.graph.roots.flatMap((_, i) =>
      g.scope && g.scope.root !== i ? [] : rows.some((row) => g.tree(i).has(row)) ? [i] : [],
    ) ?? []
  const tree = roots.length ? g.tree(roots[0]) : undefined
  const target = rows.find((row) => tree?.has(row))
  const path =
    target === undefined
      ? []
      : ((g.scope?.prefix ? g.future!.pathTo(target, g.scope.prefix) : tree!.pathTo(target)) ?? [])
  // Only share a witness across starts where every pick leads into this group.
  const starts = roots
    .filter((i) => {
      let row = g.planner!.graph.roots[i].row
      for (const [site, pick] of path) {
        const r = g.planner!.graph.rows[row]
        if (r.site !== site || r.children[pick] === undefined) return false
        row = r.children[pick]
      }
      return rows.includes(row)
    })
    .map((i) => rootTitle(g, i))
    .join(' / ')
  const steps = path.map(([site, pick]) => g.link(site + ':' + pick))
  const prior = examples.findIndex(
    (e) =>
      e.starts === starts && steps.length === e.steps.length && steps.every((step, i) => step.id === e.steps[i].id),
  )
  const key = String.fromCharCode(65 + (prior < 0 ? examples.length : prior))
  if (prior < 0)
    examples.push({
      title: [key, m.ui_conditional({}, opts), ...(tree ? [m.ui_path({}, opts)] : [])].join(g.sep),
      starts,
      steps,
    })
  return key
}

function byHistory(
  g: Guide,
  menu: string,
  rows: number[],
  examples: Example[],
  render: (row: number) => Line[],
): Line[] {
  const applicable = g.applicable(menu, rows)
  const groups = [...Map.groupBy(applicable, (i) => JSON.stringify(render(i))).values()]
  if (!groups.length) return []
  if (
    groups.length === 1 &&
    (g.scope?.past?.has(menu) ||
      (g.scope && quantify(g.scope.rows, (row) => applicable.includes(row)) === 'guaranteed'))
  )
    return render(applicable[0])

  const facts = new Map<string, { line: Line; keys: string[] }>()
  for (const group of groups) {
    const key = example(g, group, examples)
    for (const line of render(group[0])) {
      const id = JSON.stringify(line)
      if (!facts.has(id)) facts.set(id, { line, keys: [] })
      facts.get(id)!.keys.push(key)
    }
  }
  return [...facts.values()].map(({ line, keys }) => [keys.join(' / ') + g.sep, ...line])
}

export function scorePicks(p: PlannerArtifact, { root, picks }: Pick<RunScope, 'root' | 'picks'>) {
  let row = p.graph.roots[root].row
  return picks.flatMap(([menu, j]) => {
    const next = p.graph.rows[row].children[j]
    const delta = p.graph.scores[next] - p.graph.scores[row]
    row = next
    return delta ? [{ id: menu + ':' + j, delta }] : []
  })
}

export function phaseLabel({ search, later }: { search: boolean; later: boolean }, locale: Lang) {
  const message = search
    ? later
      ? m.ui_second_search
      : m.ui_first_search
    : later
      ? m.ui_return_visit
      : m.ui_first_visit
  return message({}, { locale })
}

export function hasScoreCheck(n: GuideNode) {
  return n.details.some(
    (d) => d.source === 'derived' && d.fact.kind === 'checkpoint' && d.fact.cases.some((c) => c.minimum !== null),
  )
}

export function forkLabel(changes: { exits: boolean; carry: boolean }, g: Guide) {
  const opts = { locale: g.locale }
  return [changes.exits && m.ui_ending_fork({}, opts), changes.carry && m.ui_carry_fork({}, opts)]
    .filter(Boolean)
    .join(g.sep)
}

export function promptLine(text: string, sep: string) {
  const speaker = speakerName(text)
  return speaker ? [speaker, sep, text.slice(speaker.length + 2)] : [text]
}

function details(g: Guide, n: GuideNode, d: Detail, examples: Example[]): Line[] {
  const { locale, planner: p, link, sep } = g
  const opts = { locale }
  const links = (ids: string[]) => ids.flatMap((id, i) => (i ? [sep, link(id)] : [link(id)]))
  if (d.source === 'editorial') return [g.segments(d.content[g.key])]
  const f = d.fact
  switch (f.kind) {
    case 'related':
      return [[m.ui_event_related({}, opts) + sep, g.titles.get(f.event.section)! + sep, g.token(f.event)]]
    case 'prompt':
      return [promptLine(f.text[g.key], sep)]
    case 'unreachable':
      return [[m.ui_unreachable({}, opts)]]
    case 'score':
      return [[m.ui_score({}, opts) + sep + (f.delta > 0 ? '+' : '') + f.delta]]
    case 'checkpoint': {
      if (n.kind !== 'option') return []
      const lines: Line[] = []
      const choice = ([id, j]: [string, number]) => id + ':' + j
      for (const [i, c] of f.cases.entries()) {
        const and = ' ' + m.ui_and({}, opts) + ' '
        const parts: Line = c.picks.flatMap((a, i) => (i ? [and, link(choice(a))] : [link(choice(a))]))
        if (c.minimum !== null) parts.push(and, m.ui_threshold({ minimum: c.minimum }, opts))
        if (c.exclude) parts.push(and, m.ui_not_picked({}, opts) + ' ', link(choice(c.exclude)))
        lines.push([(i ? m.ui_else_if : m.ui_check_if)({}, opts) + ' ', ...parts, ' → ', link(c.target)])
      }
      lines.push([m.ui_otherwise({}, opts), ' → ', link(f.otherwise)])
      const threshold = f.cases.find((c) => c.minimum !== null)
      if (!p || !threshold) return lines
      const scope = g.scope
      const past = scope?.past?.get(n.menu)
      const here = past ?? scope?.rows.filter((i) => p.graph.rows[i].site === n.menu) ?? []
      const tested = (picks: RunScope['picks']) =>
        threshold.picks.every((a) => picks.some((b) => choice(b) === choice(a)))
      function counted(history: Pick<RunScope, 'root' | 'picks'>): Line {
        return [
          m.ui_contributors({}, opts) + sep,
          ...scorePicks(p!, history).flatMap(({ id, delta }) => [link(id), ' +' + delta + ' ']),
        ]
      }
      if (!scope) {
        // Show a single realizable contribution breakdown in browse mode.
        // A boundary score alone does not establish that the test ran.
        for (const [root] of p.graph.roots.entries()) {
          const tree = g.tree(root)
          for (const row of tree.queue) {
            if (p.graph.rows[row].site !== n.menu || p.graph.scores[row] < threshold.minimum!) continue
            const picks = tree.pathTo(row)!
            if (!tested(picks)) continue
            lines.push([
              m.ui_path({}, opts) + sep + rootTitle(g, root) + sep + m.ui_score({}, opts) + ' ' + p.graph.scores[row],
            ])
            lines.push(counted({ root, picks }))
            return lines
          }
        }
      }
      if (!here.length) return lines
      const prefix =
        scope?.confirmed && past
          ? {
              root: scope.root,
              picks: scope.picks.slice(
                0,
                scope.picks.findIndex(([id]) => id === n.menu),
              ),
            }
          : scope
      if (scope?.confirmed && prefix && !tested(prefix.picks)) {
        lines.push([m.ui_not_evaluated({}, opts)])
        return lines
      }
      const values = [...new Set(here.map((i) => p.graph.scores[i]))].sort((a, b) => a - b)
      lines.push([m.ui_score({}, opts) + sep + values.join(' / ')])
      if (scope?.confirmed && prefix) {
        const selected = new Set(prefix.picks.map(choice))
        const first = f.cases.find(
          (c) =>
            c.picks.every((a) => selected.has(choice(a))) &&
            (!c.exclude || !selected.has(choice(c.exclude))) &&
            (c.minimum === null || values[0] >= c.minimum),
        )
        lines.push([(first === threshold ? m.ui_score_matched : m.ui_score_tested)({}, opts)], counted(prefix))
      }
      return lines
    }
    case 'phase':
      return [[phaseLabel(f, locale)]]
    case 'skip': {
      if (g.scope) {
        const evidence = { picks: new Map(g.scope.picks) }
        if (evaluate(f.rule.when, evidence) === false && f.rule.bypasses.every((b) => evaluate(b, evidence) === false))
          return []
      }
      return skipExplanation(f.rule, g.resolve, locale).map(g.segments)
    }
    case 'marker':
      return [[m.ui_all_paths_marker({}, opts)]]
    case 'clearWrite': {
      const { entry } = g.manifest
      if (entry.kind === 'carry' && entry.source.ref.id === n.id)
        return [[m.ui_write_carry({}, opts), ' ', { section: entry.section, label: g.titles.get(entry.section)! }]]
      return [[m.ui_clear_write({}, opts)]]
    }
    case 'event': {
      const event = p?.events.find((e) => e.id === n.id)
      if (!event) return []
      const option = ([site, index]: [string, number]) => site + ':' + index
      const lines: Line[] = [
        [
          (event.condition ? m.ui_event_zero : m.ui_event_picks)({}, opts) + sep,
          ...links([...event.prior, event.pick].map(option)),
        ],
      ]
      const required = entryRequirements(p!, event.id)
      if (required.length) lines.unshift([m.ui_needs_clear({}, opts) + sep, ...links(required.map((a) => a.exit))])
      if (event.scope.kind === 'linked') lines.unshift([m.ui_event_link({}, opts) + ' ', link(event.scope.from)])
      if (event.before && event.visit) lines.push([m.ui_event_visit({}, opts) + sep, link(event.visit)])
      if (event.exclude) lines.push([m.ui_event_avoid({}, opts) + sep, link(option(event.exclude))])
      return lines
    }
    case 'fork': {
      if (!p || n.kind !== 'menu') return []
      const save = p.saves.find((s) => s.menu === n.id)!
      const rows = g.eligible(save)
      if (save.kind === 'events')
        return byHistory(g, n.id, rows, examples, (i) => {
          const { outcomes } = save.comparisons.find((c) => c.row === i)!
          return [
            [m.ui_save_before({}, opts) + sep + m.ui_event_fork({}, opts)],
            ...(save.linked ? [[m.ui_event_link({}, opts) + ' ', link(p.handoff!.source)]] : []),
            ...outcomes.map((ids, j) => [
              link(n.options[j]),
              ' → ',
              ...(ids.length ? links(ids) : [m.ui_event_empty({}, opts)]),
            ]),
          ]
        })
      if (save.kind === 'resume')
        return byHistory(g, n.id, rows, examples, (i) => [
          [
            m.ui_save_resume({}, opts) + sep,
            ...links(save.exits.filter((exit) => p.guidance.nodes[i].reachable.exits.includes(exit))),
          ],
        ])
      return byHistory(g, n.id, rows, examples, (i) => {
        const { choices, changes } = saveGuidance(p, n, i)
        return [
          [m.ui_save_before({}, opts) + sep + forkLabel(changes, g)],
          ...choices.map(({ option, outcomes }) => [
            link(option),
            ' → ',
            ...links(outcomes.exits),
            ...(outcomes.carry.length ? [sep + outcomes.carry.map((h) => carryLabel(g, h)).join(' / ')] : []),
          ]),
        ]
      })
    }
    case 'choice_effect': {
      if (!p || n.kind !== 'option' || d.scope.kind !== 'rows') return []
      return byHistory(g, n.menu, d.scope.rows, examples, (i) => {
        const { excludes, commitsTo, routes } = p.guidance.nodes[i].choices[n.index]
        return [
          [m.ui_excludes({}, opts) + sep, ...links(excludes)],
          ...routes.map((id) => {
            const route = g.manifest.routes.find((r) => r.id === id)!
            return [m.ui_route_lock({}, opts) + sep, { section: route.section, label: route.label[g.key] }]
          }),
          ...(commitsTo ? [[m.ui_commits({}, opts) + sep, link(commitsTo)]] : []),
        ]
      })
    }
    case 'guidance':
      return p
        ? endingGuidance(p, n.id).map(({ root, steps }) => [
            rootTitle(g, root) + sep + m.ui_path({}, opts),
            ...(steps.length ? [] : [sep + m.ui_no_choices({}, opts)]),
            ...steps.flatMap(({ ref, status }) => [' → ', { ...g.token(g.resolve(ref)), status }]),
          ])
        : []
  }
}
export function semanticBlocks(g: Guide, node: GuideNode) {
  const { locale, link, sep } = g
  const section = g.sections.find((s) => s.id === g.manifest.owners[node.id])!
  const lines: Line[] = []
  function add(label: string, ids: string[]) {
    if (ids.length) lines.push([label + sep, ...ids.flatMap((id, i) => (i ? [sep, link(id)] : [link(id)]))])
  }
  const blocks: { detail?: Detail; lines: Line[]; roots?: number[]; examples?: Example[] }[] = []
  const examples: Example[] = []
  const scoped = new Map<string, number[]>()
  for (const d of projectNodeSemantics(node, g.spoilers)) {
    if (d.scope.kind === 'roots' && g.scope && !d.scope.roots.includes(g.scope.root)) continue
    const parts = details(g, node, d, examples)
    if (!parts.length) continue
    if (d.scope.kind !== 'roots' || g.scope || d.source !== 'derived' || d.fact.kind !== 'skip') {
      blocks.push({ detail: d, lines: parts })
      continue
    }
    // A common bypass can apply to more roots than either entrance rule.
    // Keep the original proof scope and union only the displayed clause.
    const { when, bypasses } = d.fact.rule
    for (const [i, line] of parts.entries()) {
      const key = JSON.stringify(i === 0 ? { when } : { bypass: bypasses[i - 1] })
      let roots = scoped.get(key)
      if (!roots) {
        roots = []
        scoped.set(key, roots)
        blocks.push({ detail: d, lines: [line], roots })
      }
      for (const root of d.scope.roots) if (!roots.includes(root)) roots.push(root)
    }
  }
  for (const { lines, roots } of blocks) {
    if (roots && roots.length !== g.planner?.graph.roots.length)
      lines[0].unshift(roots.map((i) => rootTitle(g, i)).join(' / ') + sep)
  }
  const outgoing = g.edges(section).flatMap(({ edge }) => (edge.from === node.id ? [edge] : []))
  const destinations = outgoing.filter((e) => !('kind' in e) || e.kind === 'flow')
  const targets = destinations.map((e) => e.to)
  switch (node.kind) {
    case 'menu':
      if (
        !blocks.some(
          (b) =>
            b.detail?.source === 'derived' &&
            b.detail.fact.kind === 'fork' &&
            g.planner?.saves.some((s) => s.menu === node.id && s.kind !== 'resume'),
        )
      )
        add(kindLabel('option', locale), node.options)
      break
    case 'option': {
      const loss = g.scope?.recovery?.loss
      if (loss && loss.menu === node.menu && loss.pick === node.index) {
        add(m.ui_first_loss({}, { locale }), [g.scope!.goal!])
        add(m.ui_last_chance({}, { locale }), [loss.menu + ':' + loss.alternative])
      }
      const status = g.status.get(node.id)
      if (status) lines.push([m[`ui_${status}`]({}, { locale })])
      add(
        m.ui_event_related({}, { locale }),
        outgoing.filter((e) => 'kind' in e && e.kind === 'requires').map((e) => e.to),
      )
      add(m.ui_from_menu({}, { locale }), [node.menu])
      if (node.details.some((d) => d.source === 'derived' && d.fact.kind === 'checkpoint')) {
        if (g.scope && targets.length === 1) add(m.ui_next({}, { locale }), targets)
        break
      }
      if (destinations.length > 1) {
        for (const edge of destinations) {
          const key = g.planner
            ? example(g, g.applicable(node.menu, edge.rows!), examples)
            : m.ui_conditional({}, { locale })
          lines.push([key + sep + m.ui_next({}, { locale }) + sep, link(edge.to)])
        }
      } else add(m.ui_next({}, { locale }), targets)
      if (g.planner && targets.length === 1 && g.nodes.get(targets[0])?.kind === 'condition') {
        const rows = g.planner.graph.rows
        const results = g
          .applicable(node.menu, destinations[0].rows!)
          .map((i) => rows[rows[i].children[node.index]].site)
        add(m.ui_boundary({}, { locale }), [...new Set(results)])
      }
      break
    }
    case 'condition': {
      const stage = g.stages.get(node.id)!
      lines.push(g.question(node))
      if (stage.count > 1 && stage.index === 1) lines.push([m.ui_short_circuit({}, { locale })])
      for (const id of targets) {
        const result = g.edges(section).find(({ edge }) => edge.from === id)!.edge.to
        lines.push([link(id), ' → ', link(result)])
      }
      break
    }
    case 'condition_branch':
      add(kindLabel('condition', locale), [node.condition])
      add(m.ui_next({}, { locale }), targets)
      break
    case 'ending':
      if (g.planner)
        add(
          m.ui_needs_clear({}, { locale }),
          entryRequirements(g.planner, node.id).map((a) => a.exit),
        )
      break
    case 'event':
      break
  }
  blocks.push({ lines })
  if (examples.length) blocks.findLast((b) => b.lines.length)!.examples = examples
  return blocks
}
export function menuDate(g: Guide, n: Extract<GuideNode, { kind: 'menu' }>) {
  if (!n.date.month) return m.ui_unknown_month({ day: n.date.day }, { locale: g.locale })
  return new Intl.DateTimeFormat(g.locale, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(Date.UTC(2000, n.date.month - 1, n.date.day))
}
export function nodeTitle(g: Guide, n: GuideNode) {
  const date = n.kind === 'menu' ? menuDate(g, n) : undefined
  const kind = kindLabel(n.kind, g.locale)
  if (n.kind === 'condition') {
    const { index, count } = g.stages.get(n.id)!
    return count > 1 ? m.ui_check_order({ index, count }, { locale: g.locale }) : kind
  }
  return [g.label(n.id).startsWith(kind) ? undefined : kind, date, g.label(n.id)].filter(Boolean).join(g.sep)
}
