import {
  localize,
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
import { digest, load, readInputs, type GamePolicy, type Source } from './source.ts'
import { layout, type Edge } from './layout.ts'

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

function project({ config, facts, nodes: physical, menus, handoff }: Source): Publication {
  const { sections, routes, game } = config
  const { plannerGraph: graph, guidance, terminals } = facts
  unique(
    sections.map((s) => s.id),
    'section',
  )
  unique(
    sections.flatMap((s) => s.scenes),
    'node owner',
  )
  unique(config.saves, 'save')
  unique(
    routes.map((r) => r.id),
    'route',
  )
  unique(
    config.achievements.map((a) => a.apiKey),
    'achievement',
  )
  const sceneSections = new Map(sections.flatMap((s) => s.scenes.map((scene) => [scene, s.id] as const)))
  const chapters = new Map(
    sections.map((s) => [s.id, s.label ?? routes.find((r) => r.id === s.id)?.label ?? localize(() => s.chapter)]),
  )
  const owners = new Map<string, string>()
  const nodes = new Map<string, GuideNode>()
  const edges: Edge[] = []
  function add(site: string, node: GuideNode) {
    const section = sceneSections.get(physical[site].scene)
    if (!section) throw Error('Unknown section for ' + site)
    if (nodes.has(node.id)) throw Error('Duplicate node owner ' + node.id)
    owners.set(node.id, section)
    nodes.set(node.id, node)
    return node
  }
  const occurrences = Map.groupBy(graph.rows.keys(), (i) => graph.rows[i].site)
  const saves = config.saves.map((menu) => {
    const rows = occurrences.get(menu)
    if (!rows?.length || rows.some((i) => !guidance.nodes[i].effect)) throw Error('Invalid save fork ' + menu)
    return { menu, rows }
  })
  const planner = plannerArtifact.parse({ graph, guidance, handoff, clearExits: facts.clearExits, saves })
  // Neither a numeric suffix nor a shared scene witnesses an API call or route.
  for (const route of routes) if (!chapters.has(route.id)) throw Error('Missing route section')
  const achievements = config.achievements.map((a) => ({ ...a, status: 'unverified' as const }))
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
      label: localize(() => '#' + (ordinal + 1)),
      date,
      options: optionIds,
      details: [],
    })
    if (prompt) detail(menu, { kind: 'prompt', text: prompt }, 'background', 'summary')
    if (facts.unreachable.includes(site)) detail(menu, { kind: 'unreachable' }, 'warning', 'caution')
    if (config.saves.includes(site)) detail(menu, { kind: 'fork' }, 'advice', 'hint')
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
  for (const [i, { site, marker }] of terminals.entries()) {
    const ending = add(site, {
      id: site,
      kind: 'ending',
      marker,
      label: { zh: '结局 ' + (i + 1), en: 'Ending ' + (i + 1), ja: 'エンディング ' + (i + 1) },
      details: [],
    })
    detail(ending, { kind: 'guidance' }, 'advice', 'hint')
    if (marker !== null) {
      const event = add(site, {
        id: 'marker:' + marker,
        kind: 'event',
        label: { zh: '脚本标记 ' + marker, en: 'Script marker ' + marker, ja: 'スクリプトマーカー ' + marker },
        exit: site,
        details: [],
      })
      detail(event, { kind: 'marker' }, 'outcome', 'path')
      edges.push({ from: site, to: event.id, kind: 'marker', port: 0 })
    }
  }
  function condition(site: string) {
    if (nodes.has(site)) return
    const predicate = physical[site].predicate!
    const label = localize(() => 'R' + predicate.left.register + ' ' + predicate.op + ' ' + predicate.right)
    add(site, { kind: 'condition', id: site, predicate, label, details: [] })
    for (const pass of [false, true]) {
      if (facts.missingGuardArms.includes(site + ':' + (pass ? 'True' : 'False'))) continue
      const id = site + ':' + Number(pass)
      add(site, {
        kind: 'condition_branch',
        condition: site,
        pass,
        id,
        label: pass ? { zh: '成立', en: 'Yes', ja: '成立' } : { zh: '不成立', en: 'No', ja: '不成立' },
        details: [],
      })
      edges.push({ from: site, to: id, kind: 'flow', port: Number(pass) })
    }
  }
  const bodies = Map.groupBy(facts.skipCauses, ({ target, when, bypasses }) => JSON.stringify([target, when, bypasses]))
  for (const group of bodies.values()) {
    const { root, ...rule } = group[0]
    const { target } = rule
    if (physical[target].kind === 'gate') condition(target)
    if (root === undefined) {
      const bypass = rule.bypasses[0]
      if (!('observed' in bypass)) throw Error('Missing observation')
      const { site, pass } = bypass.observed
      condition(site)
      edges.push({ from: site + ':' + Number(!pass), to: target, kind: 'requires', port: 0 })
    }
    detail(
      nodes.get(target)!,
      { kind: 'skip', rule },
      'prerequisite',
      'rule',
      root === undefined ? { kind: 'all' } : { kind: 'roots', roots: group.map((r) => r.root!) },
    )
  }

  function resolve(ref: GuideRef): ReferenceToken {
    if (ref.kind === 'section' && chapters.has(ref.id)) return { ref, section: ref.id, label: chapters.get(ref.id)! }
    if (ref.kind === 'route') {
      const route = routes.find((r) => r.id === ref.id)
      if (route) return { ref, section: route.id, label: route.label }
    }
    return nodeReference(ref, nodes, (id) => owners.get(id)!)
  }
  const choices = Object.values(menus).flatMap((m) => m.options)
  unique(
    (config.notes ?? []).map((n) => JSON.stringify(n)),
    'note',
  )
  for (const { owner, section, template } of config.notes ?? []) {
    if (!chapters.has(section)) throw Error('Unknown section ' + section)
    const binding = resolve(owner)
    const node = nodes.get(referenceId(owner))
    if (!node || binding.section !== section) throw Error('Invalid note owner')
    const content = parseSelectTemplate(template, resolve, (id, lang) => chapters.get(id)![lang], choices)
    node.details.push({
      source: 'editorial',
      purpose: 'background',
      ownership: ownership(node),
      priority: 'summary',
      scope: { kind: 'all' },
      content,
    })
  }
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
    const positions = layout(local, within, undefined, links)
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
    return sectionArtifact.parse({ id, nodes: sorted, ...positions, links })
  })
  function searchText(node: GuideNode) {
    const details = projectNodeSemantics(node)
    return localize((lang) => {
      const parts = new Set([node.label[lang]])
      for (const d of details) {
        if (d.source === 'editorial') parts.add(d.content[lang].map((s) => selectSegmentText(s, lang)).join(''))
        else if (d.fact.kind === 'prompt') parts.add(d.fact.text[lang])
        else if (d.fact.kind === 'skip') {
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
      section.nodes.map((node) => ({
        id: node.id,
        section: section.id,
        kind: node.kind,
        text: searchText(node),
      })),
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
    sections: sections.map(({ id, chapter }) => ({ id, chapter, label: chapters.get(id)! })),
    routes,
    calendar,
    achievements,
    exits: terminals.map((t) => t.site),
    owners: Object.fromEntries(owners),
  }
  const hash = digest([summary, artifacts, planner, search])
  const manifest = publicationManifest.parse({ ...summary, hash })
  return { manifest, sections: artifacts, planner, search }
}
