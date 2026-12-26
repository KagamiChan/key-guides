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
  type backward,
} from '@key-guides/core'
import { m, skipExplanation } from '@key-guides/web-kit/i18n'

export type Status = ReturnType<ReturnType<typeof backward>['classify']>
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
      if (a.status === 'marked') hidden.set(a.exit, number)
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
  row?: number,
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
    return (node.kind === 'event' ? m.ui_hidden_event : m.ui_hidden_ending)({ number }, { locale })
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
    if (t.ref.kind === 'section') return { section: t.section, label: t.label[key] }
    if (t.ref.kind === 'route') {
      const route = manifest.routes.find((r) => r.id === t.ref.id)!
      const exit = sections
        .find((s) => s.id === t.section)
        ?.nodes.find((n) => n.kind === 'ending' && n.marker === route.markers[0])
      return { id: exit?.id, section: t.section, label: t.label[key] }
    }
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
  return {
    manifest,
    sections,
    locale,
    key,
    spoilers,
    planner,
    status,
    row,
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
  const bits = Object.entries(p.clearBits).map(([r, mask]) => 'R' + r + ' = ' + Number(Boolean(start.history & mask)))
  return [
    title,
    g.titles.get(section),
    ...(bits.length ? bits : [m.ui_carry({}, { locale }) + ' ' + start.history]),
  ].join(g.sep)
}

function historyLabel(rows: number[], locale: Lang) {
  const ids = rows.toSorted((a, b) => a - b)
  const ranges: string[] = []
  for (let i = 0; i < ids.length; i++) {
    const start = ids[i]
    while (ids[i + 1] === ids[i] + 1) i++
    ranges.push(start === ids[i] ? String(start) : start + '–' + ids[i])
  }
  return m.ui_history_label({ rows: ranges.join(', ') }, { locale })
}
function byHistory(rows: number[], render: (row: number) => Line[], locale: Lang): Line[] {
  const groups = Map.groupBy(rows, (i) => JSON.stringify(render(i)))
  return [...groups.values()].flatMap((group) => [[historyLabel(group, locale)], ...render(group[0])])
}
function details(g: Guide, n: GuideNode, d: Detail): Line[] {
  const { locale, planner: p, link, sep } = g
  const opts = { locale }
  const links = (ids: string[]) => ids.flatMap((id, i) => (i ? [sep, link(id)] : [link(id)]))
  if (d.source === 'editorial') return [g.segments(d.content[g.key])]
  const f = d.fact
  const atMenu =
    p && g.row !== undefined && p.graph.rows[g.row].site === (n.kind === 'option' ? n.menu : n.id) ? g.row : undefined
  switch (f.kind) {
    case 'prompt':
      return [[f.text[g.key]]]
    case 'unreachable':
      return [[m.ui_unreachable({}, opts)]]
    case 'score':
      return [[m.ui_score({}, opts) + sep + (f.delta > 0 ? '+' : '') + f.delta]]
    case 'skip':
      return skipExplanation(f.rule, g.resolve, locale).map(g.segments)
    case 'marker': {
      const award = g.manifest.achievements.find((a) => a.apiKey === f.key)!
      return g.hidden.has(n.id) ? [] : [[award.description[g.key]]]
    }
    case 'fork': {
      if (!p || n.kind !== 'menu') return []
      const rows = p.saves.find((s) => s.menu === n.id)!.rows
      return byHistory(
        atMenu === undefined ? rows : [atMenu],
        (i) => {
          const { choices, effect } = saveGuidance(p, n, i)
          return [
            [m.ui_save_points({}, opts) + sep + m[`ui_${effect}`]({}, opts)],
            ...choices.map(({ option, outcomes }) => [
              link(option),
              ' → ',
              ...links(outcomes.exits),
              ...(outcomes.carry.length ? [sep + m.ui_carry({}, opts) + ' ' + outcomes.carry.join(', ')] : []),
            ]),
          ]
        },
        locale,
      )
    }
    case 'choice_effect': {
      if (!p || n.kind !== 'option' || d.scope.kind !== 'rows') return []
      return byHistory(
        d.scope.rows.filter((r) => atMenu === undefined || r === atMenu),
        (i) => {
          const { excludes, commitsTo } = p.guidance.nodes[i].choices[n.index]
          return [
            [m.ui_excludes({}, opts) + sep, ...links(excludes)],
            ...(commitsTo ? [[m.ui_commits({}, opts) + sep, link(commitsTo)]] : []),
          ]
        },
        locale,
      )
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
  const blocks = projectNodeSemantics(node).flatMap((d) => {
    const parts = details(g, node, d)
    if (!parts.length) return []
    if (d.scope.kind === 'root') parts[0].unshift(rootTitle(g, d.scope.root) + sep)
    return [{ detail: d, lines: parts }]
  })
  const destinations = [...section.edges, ...section.links].filter(
    (e) =>
      e.from === node.id &&
      (!e.rows?.length ||
        g.row === undefined ||
        node.kind !== 'option' ||
        g.planner?.graph.rows[g.row].site !== node.menu ||
        e.rows.includes(g.row)),
  )
  const targets = destinations.map((e) => e.to)
  switch (node.kind) {
    case 'menu':
      if (!blocks.some((b) => b.detail.source === 'derived' && b.detail.fact.kind === 'fork'))
        add(kindLabel('option', locale), node.options)
      break
    case 'option':
      add(m.ui_from_menu({}, { locale }), [node.menu])
      if (destinations.length > 1) {
        for (const edge of destinations) lines.push([historyLabel(edge.rows!, locale), ' → ', link(edge.to)])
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
      add(m.ui_achievements({}, { locale }), targets)
      break
    case 'event':
      add(kindLabel('ending', locale), [node.exit])
      break
  }
  return [...blocks, { detail: undefined, lines }]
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
