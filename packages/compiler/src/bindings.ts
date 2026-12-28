import { z } from 'zod'
import {
  achievement,
  eventMonitor,
  forward,
  hash,
  index,
  localize,
  type Handoff,
  type Localized,
} from '@key-guides/core'
import { digest } from './certificate.ts'
import type { Facts } from './source.ts'

const slug = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const scene = z.string().regex(/^(seen|event)\d+$/)
const site = z.string().regex(/^(seen|event)\d+\+(0|[1-9]\d*)$/)
const text = z.string().regex(/\S/)
export const gameId = z.enum(['AIR', 'Kanon'])
const header = { schema: z.literal(1), game: gameId, build: index }
const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('episode'), entry: scene }),
  z.strictObject({ kind: z.literal('linked'), entry: scene, from: site }),
])
const target = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('exit'), id: site }),
  z.strictObject({ kind: z.literal('route'), id: slug }),
])
const eventTarget = z.strictObject({ kind: z.literal('event'), id: slug })
const save = { at: site, timing: z.literal('beforeAnswer'), scope }
const compare = { ...save, kind: z.literal('compare') }
const intent = z.union([
  z.strictObject({ ...compare, dimension: z.enum(['exits', 'carry']), goals: z.array(target) }),
  z.strictObject({ ...compare, dimension: z.literal('events'), goals: z.array(eventTarget) }),
  z.strictObject({ ...save, kind: z.literal('resume'), goal: target }),
])
const ref = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('choice'), id: site, index }),
  z.strictObject({ kind: z.enum(['menu', 'exit']), id: site }),
  z.strictObject({ kind: z.enum(['section', 'route', 'event']), id: slug }),
])
// Automatic checkpoints come exclusively from the verifier.
const empty = z.strictObject({})
const guideSchema = z.strictObject({
  ...header,
  sections: z.array(z.strictObject({ id: slug, scenes: z.array(scene).min(1) })).min(1),
  routes: z.record(slug, z.strictObject({ section: slug, parent: slug.optional() })),
  endings: z.record(site, z.strictObject({ name: slug, route: slug.optional(), source: slug })),
  conditions: empty,
  events: z.record(
    slug,
    z.strictObject({
      scope,
      trigger: z.strictObject({ kind: z.literal('arm'), site, pass: z.boolean() }),
      source: slug,
      visibility: z.enum(['open', 'spoiler']),
    }),
  ),
  saves: z.record(slug, intent),
  menuTitles: z.array(site),
  notes: z.record(
    slug,
    z.strictObject({ owner: ref, selectRefs: z.array(ref), visibility: z.enum(['open', 'spoiler']) }),
  ),
})
const localeSchema = z.strictObject({
  schema: z.literal(1),
  sections: z.record(slug, text),
  routes: z.record(slug, text),
  endings: z.record(slug, z.strictObject({ safe: text, full: text })),
  events: z.record(slug, z.strictObject({ safe: text, full: text })),
  menuTitles: z.record(site, text),
  notes: z.record(slug, text),
})
const provenanceSchema = z.strictObject({
  ...header,
  app: index,
  catalog: slug,
  sources: z.record(
    slug,
    z.strictObject({ kind: z.enum(['catalog', 'archive', 'editorial', 'runtime']), locator: text, sha256: hash }),
  ),
  observations: empty,
})
type Guide = z.infer<typeof guideSchema>
type Locale = z.infer<typeof localeSchema>
function unique(values: string[], what: string) {
  if (new Set(values).size !== values.length) throw Error('Duplicate ' + what)
}
function exact(actual: string[], expected: string[], what: string) {
  unique(actual, what)
  if (actual.length !== expected.length || expected.some((k) => !actual.includes(k)))
    throw Error(what + ' inventory mismatch')
}

export function bindings(
  input: { inventory: unknown; guide: unknown; locales: unknown; provenance: unknown; catalog: unknown },
  facts: Facts,
  menus: Record<string, { date: unknown; prompt?: Localized }>,
  sourceHash: string,
  exportHash: string,
  handoff?: Handoff,
) {
  const guide = guideSchema.parse(input.guide)
  const provenance = provenanceSchema.parse(input.provenance)
  const { game, app, build } = facts.build
  if (
    guide.game !== game ||
    guide.build !== build ||
    provenance.game !== game ||
    provenance.build !== build ||
    provenance.app !== app
  )
    throw Error('Stale game or build binding')
  const { sources, catalog } = provenance
  const achievements = z.array(achievement).parse(input.catalog)
  unique(
    achievements.map((a) => a.apiKey),
    'achievement',
  )
  if (
    sources[catalog]?.kind !== 'catalog' ||
    sources[catalog].locator !== 'catalog.json' ||
    digest(input.catalog) !== sources[catalog].sha256
  )
    throw Error('Steam catalog mismatch')
  if (
    sources.source?.kind !== 'archive' ||
    sources.source.locator !== 'data/source/' + game ||
    sourceHash !== sources.source.sha256 ||
    sources.verified?.kind !== 'archive' ||
    sources.verified.locator !== 'formal/certified-facts.json#' + game ||
    exportHash !== sources.verified.sha256
  )
    throw Error('Unverified evidence bundle')
  const { sections, routes, endings, menuTitles, notes } = guide
  const sectionIds = sections.map((s) => s.id)
  unique(sectionIds, 'section')
  const scenes = sections.flatMap((s) => s.scenes)
  unique(scenes, 'node owner')
  exact(
    Object.keys(endings),
    facts.terminals.map((t) => t.site),
    'Exit',
  )
  exact(
    scenes,
    [...new Set([...Object.keys(menus), ...Object.keys(endings)].map((s) => s.split('+')[0]))],
    'Section scenes',
  )
  for (const [id, route] of Object.entries(routes)) {
    if (!Object.values(endings).some((e) => e.route === id) && !Object.values(routes).some((r) => r.parent === id))
      throw Error('Empty route ' + id)
    if (!sectionIds.includes(route.section)) throw Error('Missing route section ' + id)
    const seen = new Set<string>()
    for (let key: string | undefined = id; key; key = routes[key].parent) {
      if (!Object.hasOwn(routes, key) || seen.has(key)) throw Error('Invalid route hierarchy ' + key)
      seen.add(key)
    }
  }
  const names = Object.values(endings).map((e) => e.name)
  unique(names, 'ending name')
  const review = facts.terminals
    .map(({ site, markerOnAllPaths: marker, exitId }) => {
      const { route, name, source } = endings[site]
      if (route && !Object.hasOwn(routes, route)) throw Error('Unknown ending route ' + route)
      if (source !== 'ending-review') throw Error('Unknown editorial source ' + source)
      return [site, exitId, marker, name, route ?? null]
    })
    .sort()
  const editorial = sources['ending-review']
  exact(Object.keys(sources), [catalog, 'source', 'verified', 'ending-review', 'scene-review'], 'Evidence')
  if (
    editorial?.kind !== 'editorial' ||
    !new RegExp('^[a-f0-9]{64}:data/steam/' + game + '/events[.]json#terminals$').test(editorial.locator) ||
    digest(review) !== editorial.sha256
  )
    throw Error('Reviewed exit binding mismatch')
  exact(
    facts.guidance.groups.map((g) => g.id),
    Object.keys(routes),
    'Route group',
  )
  for (const group of facts.guidance.groups) {
    const expected = Object.keys(endings).filter((site) => {
      for (let id = endings[site].route; id; id = routes[id].parent) if (id === group.id) return true
      return false
    })
    exact(group.exits, expected, 'Route endings')
  }
  const reachable = Object.keys(menus).filter((s) => !facts.unreachable.includes(s))
  const groups = Map.groupBy(reachable, (s) => JSON.stringify([menus[s].date, menus[s].prompt]))
  exact(
    menuTitles,
    [...groups.values()].filter((group) => group.length > 1 || !menus[group[0]].prompt).flat(),
    'Menu title',
  )
  const ids = facts.events.map((e) => e.id)
  exact(Object.keys(guide.events), ids, 'Event')
  unique(
    facts.events.map((e) => eventId(e)),
    'event trigger',
  )
  const scenesReview = sources['scene-review']
  for (const e of facts.events) {
    const decl = guide.events[e.id]
    if (
      decl.source !== 'scene-review' ||
      decl.trigger.site !== e.trigger.site ||
      decl.trigger.pass !== e.trigger.pass ||
      decl.scope.kind !== e.scope.kind ||
      decl.scope.entry !== e.scope.entry ||
      (decl.scope.kind === 'linked' && (e.scope.kind !== 'linked' || decl.scope.from !== e.scope.from))
    )
      throw Error('Unproved event binding ' + e.id)
  }
  const locales = z.strictObject({ zh: localeSchema, en: localeSchema, ja: localeSchema }).parse(input.locales)
  for (const locale of Object.values(locales)) {
    exact(
      Object.keys(locale.sections),
      sectionIds.filter((id) => routes[id]?.section !== id),
      'Locale section',
    )
    exact(Object.keys(locale.routes), Object.keys(routes), 'Locale route')
    exact(Object.keys(locale.endings), names, 'Locale ending')
    exact(Object.keys(locale.menuTitles), menuTitles, 'Locale menu title')
    exact(Object.keys(locale.events), ids, 'Locale event')
    for (const mode of ['safe', 'full'] as const)
      unique(
        ids.map((id) => locale.events[id][mode]),
        mode + ' event label',
      )
    exact(Object.keys(locale.notes), Object.keys(notes), 'Locale note')
    for (const mode of ['safe', 'full'] as const)
      unique(
        names.map((name) => locale.endings[name][mode]),
        mode + ' ending label',
      )
  }
  const reviewedEvents = ids.map((k) => [
    k,
    guide.events[k].visibility,
    locales.zh.events[k],
    locales.en.events[k],
    locales.ja.events[k],
  ])
  if (
    scenesReview?.kind !== 'editorial' ||
    scenesReview.locator !== 'data/evidence/' + game + '/events.json' ||
    scenesReview.sha256 !== digest([input.inventory, reviewedEvents])
  )
    throw Error('Reviewed event binding mismatch')
  const label = (get: (locale: Locale) => string) => localize((k) => get(locales[k]))
  const saves = saveRows(guide, facts, handoff)
  function nodeRef(reference: z.infer<typeof ref>) {
    if (reference.kind !== 'event') return reference
    const event = facts.events.find((e) => e.id === reference.id)
    if (!event) throw Error('Unknown event reference')
    return { ...reference, id: eventId(event) }
  }
  return {
    sections: sections.map(({ id, scenes }) => ({ id, scenes, label: label((l) => l.sections[id] ?? l.routes[id]) })),
    routes: Object.entries(routes).map(([id, r]) => ({ id, ...r, label: label((l) => l.routes[id]) })),
    endings: Object.fromEntries(
      Object.entries(endings).map(([site, { name, route }]) => [
        site,
        { name, route, label: label((l) => l.endings[name].safe), full: label((l) => l.endings[name].full) },
      ]),
    ),
    events: facts.events.map((e) => ({
      goal: { ...e, id: eventId(e) },
      label: label((l) => l.events[e.id][guide.events[e.id].visibility === 'open' ? 'full' : 'safe']),
      full: label((l) => l.events[e.id].full),
    })),
    menuTitles: Object.fromEntries(menuTitles.map((site) => [site, label((l) => l.menuTitles[site])])),
    notes: Object.entries(notes).map(([id, { owner, selectRefs, visibility }]) => ({
      owner: nodeRef(owner),
      visibility,
      template: { refs: selectRefs.map(nodeRef), text: label((l) => l.notes[id]) },
    })),
    saves,
    achievements,
  }
}

// Keep title-bearing editorial slugs out of public URLs and Markdown.
function eventId(e: Facts['events'][number]) {
  return 'event:' + e.trigger.site + ':' + Number(e.trigger.pass)
}

function saveRows(guide: Guide, facts: Facts, handoff?: Handoff) {
  const { plannerGraph: graph, guidance } = facts
  const starts = graph.roots.map((r) => forward(graph, r.row))
  const byMenu = Map.groupBy(graph.rows.keys(), (i) => graph.rows[i].site)
  function exits(goal: z.infer<typeof target>) {
    const result =
      goal.kind === 'exit'
        ? Object.hasOwn(guide.endings, goal.id)
          ? [goal.id]
          : []
        : (guidance.groups.find((g) => g.id === goal.id)?.exits ?? [])
    if (!result.length) throw Error('Unknown save target ' + goal.id)
    return result
  }
  const intents = Object.values(guide.saves)
  unique(
    intents.map((s) => s.at),
    'save',
  )
  return intents.map((s) => {
    const { at: menu, scope } = s
    if (scope.kind === 'linked' && (scope.entry !== handoff?.scene || scope.from !== handoff.source))
      throw Error('Invalid save link')
    const goals = s.kind === 'resume' ? [s.goal] : s.goals
    unique(
      goals.map((g) => g.id),
      'save goal',
    )

    const live = (byMenu.get(menu) ?? []).filter(
      (i) =>
        graph.rows[i].children.length && starts.some((tree, j) => graph.roots[j].scene === scope.entry && tree.has(i)),
    )
    if (s.kind === 'compare' && s.dimension === 'events') {
      const events = goals.length
        ? goals.map((goal) => {
            const e = facts.events.find((e) => e.id === goal.id)
            if (goal.kind !== 'event' || !e) throw Error('Unknown event goal')
            return e
          })
        : facts.events
      if (scope.kind === 'episode' && scope.entry === handoff?.scene) throw Error('Unproved direct event save')
      const comparisons = live.map((row) => ({ row, outcomes: graph.rows[row].children.map(() => [] as string[]) }))
      for (const e of events) {
        const monitor = eventMonitor(graph, e, handoff)
        const starts = monitor.origins.map(monitor.start)
        const positions = monitor.positions(starts, menu)
        let useful = false
        for (const { row, outcomes } of comparisons) {
          const siblings = positions
            .filter((pos) => pos.row === row)
            .map((pos) => outcomes.map((_, j) => !pos.hit && !!monitor.plan(monitor.answer(pos, j))))
          const [first] = siblings
          if (!first) continue
          if (siblings.some((set) => set.some((v, i) => v !== first[i])))
            throw Error('Ambiguous event comparison ' + menu)
          if (first.every((v) => v === first[0])) continue
          useful = true
          first.forEach((v, j) => {
            if (v) outcomes[j].push(eventId(e))
          })
        }
        if (!useful && goals.length) throw Error('No comparison for ' + e.id)
      }
      const useful = comparisons.filter((c) => c.outcomes.some((a) => a.length))
      if (!useful.length) throw Error('No comparison at ' + menu)
      return {
        kind: 'events' as const,
        menu,
        rows: useful.map((c) => c.row),
        comparisons: useful,
        linked: events.some((e) => e.scope.kind === 'linked'),
      }
    }
    const targets = (s.kind === 'resume' ? [s.goal] : s.goals).map(exits)
    const possible = (i: number, ids: string[]) => guidance.nodes[i].reachable.exits.some((id) => ids.includes(id))
    if (!live.length || targets.some((ids) => !live.some((i) => possible(i, ids))))
      throw Error('Unreachable save ' + menu)
    if (s.kind === 'resume')
      return { kind: s.kind, menu, rows: live.filter((i) => possible(i, targets[0])), exits: targets[0] }
    if (s.dimension === 'carry' && targets.length) throw Error('Carry classes are derived')
    const dimension = s.dimension

    const rows = live.filter((i) => {
      if (!targets.length) return guidance.nodes[i].changes[dimension]
      const sets = graph.rows[i].children.map((j) => targets.map((ids) => possible(j, ids)))
      return new Set(sets.map((v) => JSON.stringify(v))).size > 1
    })
    if (!rows.length) throw Error('No comparison at ' + menu)
    return { kind: s.kind, menu, rows, dimension: s.dimension }
  })
}
