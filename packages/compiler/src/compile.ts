import {
  localize,
  visibleLabel,
  explainSkip,
  localeSeparator,
  parseSelectTemplate,
  nodeReference,
  referenceId,
  projectNodeSemantics,
  selectSegmentText,
  plannerArtifact,
  publicationManifest,
  searchArtifact,
  sectionArtifact,
  type Detail,
  type GuideNode,
  type GuideRef,
  type Publication,
  type ReferenceToken,
  type SectionArtifact,
} from '@key-guides/core'
import { digest } from './certificate.ts'
import { load, readInputs, type GamePolicy, type Source } from './source.ts'
import { layout, type Edge } from './layout.ts'
import { insertConditions } from './conditions.ts'

function unique(ids: string[], what: string) {
  if (new Set(ids).size !== ids.length) throw Error('Duplicate ' + what)
}
function ownership(node: GuideNode): Detail['ownership'] {
  switch (node.kind) {
    case 'menu':
      return 'menu'
    case 'option':
      return 'option'
    case 'condition':
    case 'condition_branch':
      return 'condition'
    case 'ending':
    case 'event':
      return 'path'
  }
}
type Derived = Extract<Detail, { source: 'derived' }>
function detail(
  node: GuideNode,
  fact: Derived['fact'],
  purpose: Derived['purpose'],
  priority: Derived['priority'],
  scope: Detail['scope'] = { kind: 'all' },
) {
  node.details.push({ ownership: ownership(node), source: 'derived', scope, fact, purpose, priority })
}

export function compile(policy: GamePolicy, root = process.cwd()): Publication {
  return project(load(policy, readInputs(root, policy.game)))
}

export function project({ config, facts, nodes: physical, menus, handoff, trophies }: Source): Publication {
  const { sections, routes, game } = config
  const { plannerGraph: graph, guidance, terminals } = facts
  const sceneSections = new Map(sections.flatMap((s) => s.scenes.map((scene) => [scene, s.id] as const)))
  const chapters = new Map(sections.map((s) => [s.id, s.label]))
  const owners = new Map<string, string>()
  const nodes = new Map<string, GuideNode>()
  const edges: Edge[] = []
  function add(site: string, node: GuideNode) {
    const section = sceneSections.get(site.split('+')[0])
    if (!section) throw Error('Unknown section for ' + site)
    if (nodes.has(node.id)) throw Error('Duplicate node owner ' + node.id)
    owners.set(node.id, section)
    nodes.set(node.id, node)
    return node
  }
  const occurrences = Map.groupBy(graph.rows.keys(), (i) => graph.rows[i].site)
  const { saves } = config
  const planner = plannerArtifact.parse({
    graph,
    paths: facts.paths,
    conditionAudit: facts.conditionAudit,
    gateCuts: facts.skipCauses.filter((c) => !('root' in c)),
    compounds: facts.conditions.filter((p) => p.steps.some((s) => s.basis.kind === 'outcomes')),
    events: config.events.map((e) => e.goal),
    guidance,
    handoff,
    historyAxes: facts.historyAxes,
    saves,
  })
  const requests = new Set(
    [trophies.completion, ...trophies.story, trophies.gallery, trophies.music].map((n) =>
      trophies.format.replace('%03d', String(n).padStart(3, '0')),
    ),
  )
  const achievements: Publication['manifest']['achievements'] = config.achievements.map((a) => ({
    ...a,
    status: requests.has(a.apiKey) ? 'native_request_checked' : 'unverified',
  }))
  const ordered = [...occurrences.keys(), ...facts.unreachable].filter((site) => menus[site])
  // Use script order within a scene, independent of planner row allocation.
  const sceneOrder = sections.flatMap((s) => s.scenes)
  ordered.sort(
    (a, b) =>
      sceneOrder.indexOf(physical[a].scene) - sceneOrder.indexOf(physical[b].scene) ||
      physical[a].offset - physical[b].offset,
  )
  for (const [ordinal, site] of ordered.entries()) {
    const { date, options, prompt } = menus[site]
    const optionIds = options.map((_, i) => site + ':' + i)
    const menu = add(site, {
      kind: 'menu',
      id: site,
      label: localize((lang) => {
        const caption = config.menuTitles[site]?.[lang]
        return '#' + (ordinal + 1) + (caption ? localeSeparator(lang) + caption : '')
      }),
      date,
      options: optionIds,
      details: [],
    })
    if (prompt) detail(menu, { kind: 'prompt', text: prompt }, 'background', 'summary')
    if (facts.unreachable.includes(site)) detail(menu, { kind: 'unreachable' }, 'warning', 'caution')
    const save = saves.find((s) => s.menu === site)
    if (save) detail(menu, { kind: 'fork' }, 'advice', 'hint', { kind: 'rows', rows: save.rows })
    options.forEach((label, index) => {
      const id = optionIds[index]
      const option = add(site, { kind: 'option', id, menu: site, index, label, details: [] })
      const delta = physical[site].options![index].score
      if (delta) detail(option, { kind: 'score', delta }, 'outcome', 'rule')
      const rows = occurrences.get(site) ?? []
      const affected = rows.filter((i) => guidance.nodes[i].choices[index].excludes.length > 0)
      if (affected.length)
        detail(option, { kind: 'choice_effect' }, 'outcome', 'rule', { kind: 'rows', rows: affected })
      edges.push({ from: site, to: id, kind: 'flow', port: index })
      const destinations = Map.groupBy(rows, (i) => graph.rows[graph.rows[i].children[index]].site)
      for (const [to, rows] of destinations) edges.push({ from: id, to, port: 0, kind: 'flow', rows })
    })
  }
  for (const { site, markerOnAllPaths: marker, clear } of terminals) {
    const ending = add(site, { id: site, kind: 'ending', ...config.endings[site], details: [] })
    detail(ending, { kind: 'guidance' }, 'advice', 'hint')
    if (clear !== null) detail(ending, { kind: 'clearWrite' }, 'outcome', 'summary')
    if (marker !== null) detail(ending, { kind: 'marker', number: marker }, 'background', 'path')
  }
  // Gate cuts are certified entrance constraints, not questions for the player.
  // Keep the complete row-scoped answer edges and the proved pick prerequisites.
  const scoped = facts.skipCauses.filter((c) => 'root' in c)
  const bodies = Map.groupBy(scoped, ({ target, when, bypasses, entranceSufficient }) =>
    JSON.stringify([target, when, bypasses, entranceSufficient]),
  )
  for (const group of bodies.values()) {
    const { target, when, bypasses, strength, entranceSufficient } = group[0]
    detail(
      nodes.get(target)!,
      { kind: 'skip', rule: { target, when, bypasses, strength, entranceSufficient } },
      'prerequisite',
      'rule',
      {
        kind: 'roots',
        roots: group.map((r) => r.root),
      },
    )
  }

  function resolve(ref: GuideRef): ReferenceToken {
    if (ref.kind === 'section' && chapters.has(ref.id)) return { ref, section: ref.id, label: chapters.get(ref.id)! }
    if (ref.kind === 'route') {
      const route = routes.find((r) => r.id === ref.id)
      if (route) return { ref, section: route.section, label: route.label }
    }
    return nodeReference(ref, nodes, (id) => owners.get(id)!)
  }
  const partitions = insertConditions(facts, nodes, edges, add, resolve)
  for (const { goal, label, full } of config.events) {
    const { id, trigger, prior, pick } = goal
    const option = ([site, index]: [string, number]) => site + ':' + index
    const node = add(trigger.site, { id, kind: 'event', occurrence: trigger.site, label, full, details: [] })
    const choices = [...prior, pick].map(option)
    detail(node, { kind: 'event' }, 'prerequisite', 'rule')
    for (const from of choices)
      if (owners.get(from) === owners.get(id)) edges.push({ from, to: id, kind: 'requires', port: 0 })
      else detail(nodes.get(from)!, { kind: 'related', event: resolve({ kind: 'event', id }) }, 'outcome', 'path')
  }
  const choices = Object.values(menus).flatMap((m) => m.options)
  unique(
    config.notes.map((n) => JSON.stringify([n.owner, n.template])),
    'note',
  )
  for (const { owner, template, visibility } of config.notes) {
    resolve(owner)
    const node = nodes.get(referenceId(owner))
    if (!node) throw Error('Invalid note owner')
    const content = parseSelectTemplate(template, resolve, (id, lang) => chapters.get(id)![lang], choices)
    node.details.push({
      source: 'editorial',
      visibility,
      purpose: 'background',
      ownership: ownership(node),
      priority: 'summary',
      scope: { kind: 'all' },
      content,
    })
  }
  const eventBoundaries = new Map(
    planner.events.map((e) => [e.id, e.frontier.filter((id) => !facts.unreachable.includes(id))]),
  )
  const artifacts = sections.map(({ id }) => {
    const local = [...nodes.values()].filter((node) => owners.get(node.id) === id)
    const links: SectionArtifact['links'] = []
    const within = edges.filter((edge) => {
      if (owners.get(edge.from) !== id) return false
      const section = owners.get(edge.to)
      if (!section) throw Error('Dangling edge ' + edge.to)
      if (section === id) return true
      links.push({ from: edge.from, to: edge.to, section, rows: edge.rows ?? [] })
      return false
    })
    const positions = layout(local, within, undefined, links, eventBoundaries)
    // Keep each question or check next to its alternatives in reading and export.
    const branches = Map.groupBy(
      local.filter((n) => n.kind === 'condition_branch'),
      (n) => n.condition,
    )
    const sorted = positions.cards.flatMap(({ id }) => {
      const node = nodes.get(id)!
      if (node.kind === 'option' || node.kind === 'condition_branch') return []
      if (node.kind === 'condition') return [node, ...(branches.get(id) ?? [])]
      return node.kind === 'menu' ? [node, ...node.options.map((option) => nodes.get(option)!)] : [node]
    })
    return sectionArtifact.parse({
      id,
      nodes: sorted,
      ...positions,
      links,
      partitions: partitions.filter((p) => sceneSections.get(physical[p.steps[0].site].scene) === id),
    })
  })
  function searchText(node: GuideNode, spoilers: boolean) {
    const details = projectNodeSemantics(node, spoilers)
    return localize((lang) => {
      const parts = new Set([
        node.kind === 'option'
          ? resolve({ kind: 'choice', id: node.menu, index: node.index }).label[lang]
          : visibleLabel(node, spoilers)[lang],
      ])
      for (const d of details) {
        if (d.source === 'editorial')
          parts.add(d.content[lang].map((s) => selectSegmentText(s, lang, spoilers)).join(''))
        else if (d.fact.kind === 'prompt') parts.add(d.fact.text[lang])
        else if (d.fact.kind === 'checkpoint') {
          for (const c of d.fact.cases) {
            for (const [id, index] of [...c.picks, ...(c.exclude ? [c.exclude] : [])])
              parts.add(resolve({ kind: 'choice', id, index }).label[lang])
            if (c.minimum !== null) parts.add('≥ ' + c.minimum)
          }
        } else if (d.fact.kind === 'skip') {
          const explanation = explainSkip(d.fact.rule, resolve, lang)
          for (const segment of [...explanation.when, ...explanation.bypasses.flat()]) {
            if (typeof segment !== 'string') parts.add(segment.label[lang])
          }
        }
      }
      return [...parts].join(localeSeparator(lang))
    })
  }
  const search = searchArtifact.parse({
    documents: artifacts.flatMap((section) =>
      section.nodes
        .filter((n) => n.kind !== 'condition_branch')
        .map((node) => {
          const facets = new Set<string>()
          if (node.kind === 'condition') {
            facets.add('condition')
            if (node.ref.kind === 'exit') facets.add('inherited')
          }
          for (const detail of node.details) {
            if (detail.source !== 'derived') continue
            const f = detail.fact
            if (f.kind === 'fork') facets.add('save_points')
            if (f.kind === 'score') facets.add('score')
            if (
              f.kind === 'clearWrite' ||
              (f.kind === 'event' && planner.events.find((e) => e.id === node.id)?.scope.kind === 'linked')
            )
              facets.add('inherited')
            if (f.kind === 'checkpoint') {
              facets.add('condition')
              if (f.cases.some((c) => c.minimum !== null)) {
                facets.add('points_check')
                facets.add('score')
              }
            }
          }
          const text = searchText(node, false)
          const revealed = searchText(node, true)
          return {
            id: node.id,
            section: section.id,
            kind: node.kind,
            facets: [...facets],
            text,
            ...(JSON.stringify(text) === JSON.stringify(revealed) ? {} : { revealed }),
          }
        }),
    ),
  })
  const days = Map.groupBy(config.calendar ? ordered : [], (site) => {
    const { month, day } = menus[site].date
    const pad = (n: number) => String(n).padStart(2, '0')
    return (month ? pad(month) : 'unknown') + '-' + pad(day)
  })
  const calendar = [...days.keys()]
    .sort()
    .map((day) => ({ day, menus: days.get(day)!.map((id) => ({ id, label: nodes.get(id)!.label })) }))
  const summary = {
    game,
    build: facts.build.build,
    sections: sections.map(({ id, label }) => ({ id, label })),
    routes,
    calendar,
    achievements,
    trustBoundary: { gaps: facts.gaps, achievementCeiling: 'native_request_checked', grants: [] },
    chapterUnlocks: facts.chapterUnlocks.map(({ scene, flags }) => ({
      scene,
      flags,
      section: owners.get(graph.rows[graph.roots.find((r) => r.scene === scene)!.row].site),
      sources: flags.map((k) => resolve({ kind: 'exit', id: terminals.find((t) => t.clear === k)!.site })),
    })),
    gallery: facts.gallery,
    markedExits: terminals.filter((t) => t.markerOnAllPaths !== null).length,
    entry: handoff
      ? {
          kind: 'carry',
          section: sceneSections.get(handoff.scene),
          source: resolve({ kind: 'exit', id: handoff.source }),
          menu: resolve({ kind: 'menu', id: handoff.heardPick[0] }),
        }
      : { kind: 'history', sources: facts.historyAxes.map((axis) => resolve({ kind: 'exit', id: axis.exit })) },
    exits: terminals.map((t) => t.site),
    owners: Object.fromEntries(owners),
  }
  const hash = digest([publicationManifest.omit({ hash: true }).parse(summary), artifacts, planner, search])
  const manifest = publicationManifest.parse({ ...summary, hash })
  return { manifest, sections: artifacts, planner, search }
}
