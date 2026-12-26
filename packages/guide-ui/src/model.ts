import {
  LANG_KEY,
  localeSeparator,
  nodeReference,
  projectNodeSemantics,
  qualifyCommentLinks,
  referenceId,
  endingGuidance,
  saveGuidance,
  type Lang,
  type GuideNode,
  type PlannerArtifact,
  type PublicationManifest,
  type SectionArtifact,
  type Segment,
  type Detail,
  type ReferenceToken,
  type GuideRef,
  forward,
  type PickStep,
  evaluate,
} from '@key-guides/core'
import { m, skipExplanation } from '@key-guides/web-kit/i18n'

export type Status = 'required' | 'optional' | 'trap' | 'risk' | 'viable'
export type Link = { id?: string; section: string; label: string; status?: Status }
export type Line = (string | Link)[]
export const kindLabel = (kind: GuideNode['kind'], locale: Lang) => m[`ui_${kind}`]({}, { locale })
export function hiddenIds(manifest: PublicationManifest, spoilers: boolean) {
  const hidden = new Map<string, number>()
  if (!spoilers)
    for (const a of manifest.achievements) {
      if (!a.hidden) continue
      const number = Number(a.apiKey.slice('ACHIEVEMENT_'.length))
      hidden.set(a.apiKey, number)
    }
  if (!spoilers)
    for (const id of Object.keys(manifest.owners)) {
      if (id.startsWith('marker:')) hidden.set(id, Number(id.slice(7)))
    }
  return hidden
}

export function createGuide(
  manifest: PublicationManifest,
  sections: SectionArtifact[],
  locale: Lang,
  spoilers = false,
  planner?: PlannerArtifact,
  status: ReadonlyMap<string, Status> = new Map(),
  scope?: { root: number; rows: number[]; picks: PickStep[] },
) {
  const key = LANG_KEY[locale]
  const nodes = new Map(sections.flatMap((s) => s.nodes.map((n) => [n.id, n] as const)))
  const hidden = hiddenIds(manifest, spoilers)
  const sep = localeSeparator(locale)
  const titles = new Map(manifest.sections.map((s) => [s.id, s.label[key]]))
  const resolve = (ref: GuideRef) => nodeReference(ref, nodes, (id) => manifest.owners[id])
  function label(id: string) {
    const node = nodes.get(id)!
    const number = hidden.get(id)
    if (number === undefined) return node.label[key]
    return m.ui_hidden_event({ number }, { locale })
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
      label: hidden.has(id) ? (nodes.has(id) ? label(id) : m.ui_hidden({}, { locale })) : t.label[key],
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
  function applicable(menu: string, rows: number[]) {
    if (!scope || !planner) return rows
    const here = scope.rows.filter((i) => planner.graph.rows[i].site === menu)
    if (here.length) return rows.filter((i) => here.includes(i))
    return rows.filter((i) => tree(scope.root).has(i))
  }
  const projected = new Map<SectionArtifact, ReturnType<typeof projectEdges>>()
  function edges(section: SectionArtifact) {
    if (!projected.has(section)) projected.set(section, projectEdges(section))
    return projected.get(section)!
  }
  function projectEdges(section: SectionArtifact) {
    const visible = [...section.edges, ...section.links].filter((e) => {
      const n = nodes.get(e.from)
      return !e.rows?.length || n?.kind !== 'option' || applicable(n.menu, e.rows).length
    })
    const bySource = Map.groupBy(visible, (e) => e.from)
    return visible.map((edge) => ({ edge, conditional: !!edge.rows?.length && bySource.get(edge.from)!.length > 1 }))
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
    edges,
    nodes,
    sep,
    hidden,
    titles,
    label,
    link,
    resolve,
    segments,
    token,
    href,
  }
}
export type Guide = ReturnType<typeof createGuide>

export function rootTitle(g: Guide, root: number) {
  const { planner: p, locale } = g
  const title = m.ui_root_label({ root: root + 1 }, { locale })
  if (!p || !p.graph.roots[root]) return title
  const start = p.graph.roots[root]
  const section = g.manifest.owners[p.graph.rows[start.row].site]
  const bits = p.clearExits.map(
    (id, i) => (start.history & (1 << i) ? m.ui_cleared : m.ui_uncleared)({}, { locale }) + ' ' + g.label(id),
  )
  if (start.scene === p.handoff?.scene) bits.push(carryLabel(g, start.history))
  return [g.titles.get(section), ...bits].join(g.sep)
}

function carryLabel(g: Guide, history: number) {
  return (
    m.ui_carry({}, { locale: g.locale }) + g.sep + (history ? m.ui_carried : m.ui_not_carried)({}, { locale: g.locale })
  )
}

// A witness illustrates one compatible prefix. It never implies necessity.
function example(g: Guide, rows: number[]): Line {
  const opts = { locale: g.locale }
  const label = m.ui_conditional({}, opts)
  if (!g.planner) return [label]
  const roots = g.planner.graph.roots.flatMap((_, i) =>
    g.scope && g.scope.root !== i ? [] : rows.some((row) => g.tree(i).has(row)) ? [i] : [],
  )
  if (!roots.length) return [label]
  const tree = g.tree(roots[0])
  const path = tree.pathTo(rows.find((row) => tree.has(row))!)!
  return [
    label + g.sep + roots.map((i) => rootTitle(g, i)).join(' / ') + g.sep + m.ui_path({}, opts),
    ...path.flatMap(([site, pick]) => [' → ', g.link(site + ':' + pick)]),
  ]
}
function byHistory(g: Guide, menu: string, rows: number[], render: (row: number) => Line[]): Line[] {
  const applicable = g.applicable(menu, rows)
  const groups = [...Map.groupBy(applicable, (i) => JSON.stringify(render(i))).values()]
  if (!groups.length) return []
  if (groups.length === 1 && g.scope?.rows.length === 1 && g.scope.rows[0] === applicable[0])
    return render(applicable[0])

  // Keep each complete outcome profile identifiable even when several
  // profiles share one consequence. Letters refer to examples on this node.
  const facts = new Map<string, { line: Line; examples: string[] }>()
  const paths = groups.map((group, i) => {
    const key = String.fromCharCode(65 + i)
    for (const line of render(group[0])) {
      const id = JSON.stringify(line)
      if (!facts.has(id)) facts.set(id, { line, examples: [] })
      facts.get(id)!.examples.push(key)
    }
    return [...(groups.length > 1 ? [key + g.sep] : []), ...example(g, group)]
  })
  return [
    ...paths,
    ...[...facts.values()].map(({ line, examples }) =>
      examples.length === groups.length ? line : [examples.join(' / ') + g.sep, ...line],
    ),
  ]
}

function details(g: Guide, n: GuideNode, d: Detail): Line[] {
  const { locale, planner: p, link, sep } = g
  const opts = { locale }
  const links = (ids: string[]) => ids.flatMap((id, i) => (i ? [sep, link(id)] : [link(id)]))
  if (d.source === 'editorial') return [g.segments(d.content[g.key])]
  const f = d.fact
  switch (f.kind) {
    case 'prompt':
      return [[f.text[g.key]]]
    case 'unreachable':
      return [[m.ui_unreachable({}, opts)]]
    case 'score':
      return [[m.ui_score({}, opts) + sep + (f.delta > 0 ? '+' : '') + f.delta]]
    case 'skip': {
      if (g.scope) {
        const evidence = { picks: new Map(g.scope.picks) }
        if (evaluate(f.rule.when, evidence) === false && f.rule.bypasses.every((b) => evaluate(b, evidence) === false))
          return []
      }
      return skipExplanation(f.rule, g.resolve, locale).map(g.segments)
    }
    case 'marker':
      return [[m.ui_marker_gap({}, opts)]]
    case 'fork': {
      if (!p || n.kind !== 'menu') return []
      const rows = p.saves.find((s) => s.menu === n.id)!.rows
      return byHistory(g, n.id, rows, (i) => {
        const { choices, effect } = saveGuidance(p, n, i)
        return [
          [m.ui_save_points({}, opts) + sep + m[`ui_${effect}`]({}, opts)],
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
      return byHistory(g, n.menu, d.scope.rows, (i) => {
        const { excludes, commitsTo } = p.guidance.nodes[i].choices[n.index]
        return [
          [m.ui_excludes({}, opts) + sep, ...links(excludes)],
          ...(commitsTo ? [[m.ui_commits({}, opts) + sep, link(commitsTo)]] : []),
        ]
      })
    }
    case 'guidance':
      return p
        ? endingGuidance(p, n.id).map(({ root, steps }) => [
            rootTitle(g, root) + sep + m.ui_path({}, opts),
            ...steps.flatMap(({ ref, required }) => [
              ' → ',
              { ...g.token(g.resolve(ref)), status: required ? ('required' as const) : ('optional' as const) },
            ]),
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
  const blocks: { detail: Detail; lines: Line[]; roots?: number[] }[] = []
  const scoped = new Map<string, number[]>()
  for (const d of projectNodeSemantics(node)) {
    if (d.scope.kind === 'roots' && g.scope && !d.scope.roots.includes(g.scope.root)) continue
    const parts = details(g, node, d)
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
  const destinations = g.edges(section).flatMap(({ edge }) => (edge.from === node.id ? [edge] : []))
  const targets = destinations.map((e) => e.to)
  switch (node.kind) {
    case 'menu':
      if (!blocks.some((b) => b.detail.source === 'derived' && b.detail.fact.kind === 'fork'))
        add(kindLabel('option', locale), node.options)
      break
    case 'option':
      add(m.ui_from_menu({}, { locale }), [node.menu])
      if (destinations.length > 1) {
        for (const edge of destinations)
          lines.push([...example(g, g.applicable(node.menu, edge.rows!)), ' → ', link(edge.to)])
      } else add(m.ui_next({}, { locale }), targets)
      break
    case 'condition':
      add(kindLabel('condition_branch', locale), targets)
      break
    case 'condition_branch':
      add(kindLabel('condition', locale), [node.condition])
      add(m.ui_required_by({}, { locale }), targets)
      break
    case 'ending':
      add(kindLabel('event', locale), targets)
      break
    case 'event':
      add(kindLabel('ending', locale), [node.exit])
      break
  }
  return [...blocks, { detail: undefined, lines, roots: undefined }]
}
export function nodeTitle(g: Guide, n: GuideNode) {
  const date =
    n.kind === 'menu'
      ? new Intl.DateTimeFormat(g.locale, {
          timeZone: 'UTC',
          month: n.date.month ? 'short' : undefined,
          day: 'numeric',
        }).format(Date.UTC(2000, (n.date.month ?? 1) - 1, n.date.day))
      : undefined
  const kind = kindLabel(n.kind, g.locale)
  return [g.hidden.has(n.id) || g.label(n.id).startsWith(kind) ? undefined : kind, date, g.label(n.id)]
    .filter(Boolean)
    .join(g.sep)
}
