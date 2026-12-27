import { expect, test } from 'vitest'
import { air } from '@key-guides/air'
import { kanon } from '@key-guides/kanon'
import { compile } from '@key-guides/compiler'
import { forward, LANGS, pathNodes } from '@key-guides/core'
import { loadUi, m } from '@key-guides/web-kit/i18n'
import { createGuide, semanticBlocks, planRun, searchIndex } from '../src/index.ts'

const a = compile(air)
const k = compile(kanon)

test('related events across chapters are drawer references, independent of planner loading', async () => {
  await loadUi('en')
  for (const { manifest, sections, planner } of [a, k]) {
    const guides = new Map(sections.map((s) => [s.id, createGuide(manifest, [s], 'en')]))
    const links = new Set<string>()
    for (const e of planner.events) {
      for (const pick of [...e.prior, e.pick]) {
        const id = pick.join(':')
        const owner = manifest.owners[id]
        if (owner === manifest.owners[e.id]) continue
        const g = guides.get(owner)!
        const parts = semanticBlocks(g, g.nodes.get(id)!).flatMap((b) => b.lines.flat())
        expect(parts).toContainEqual(expect.objectContaining({ id: e.id, section: manifest.owners[e.id] }))
        expect(g.sections[0].links.some((l) => l.to === e.id)).toBe(false)
        links.add(id + '>' + e.id)
      }
    }
    expect(links.size).toBe(manifest.game === 'AIR' ? 30 : 3)
  }
})

test('localized search uses safe facets without revealing hidden achievements', async () => {
  for (const locale of LANGS) {
    await loadUi(locale)
    const opts = { locale }
    const query = await searchIndex(createGuide(k.manifest, k.sections, locale), k.search)
    expect(query(m.ui_inherited({}, opts), 'condition').length).toBeGreaterThan(0)
    expect(query(m.ui_score({}, opts)).map((h) => h.id)).toContain('seen160+165324:1')
    expect(query(m.ui_save_points({}, opts), 'menu').map((h) => h.id)).toContain('seen110+173686')
    const achievements = query(m.ui_achievements({}, opts), 'achievements')
    expect(achievements.length).toBe(k.manifest.achievements.length)
    for (const hit of achievements) {
      const item = k.manifest.achievements.find((a) => a.apiKey === hit.id)!
      if (item.hidden) expect(hit.text).toContain(m.ui_hidden({}, opts))
    }
  }
})

test('confirmed history follows the actual arms through reconverging paths', () => {
  const { planner, manifest, sections } = a
  const tree = forward(planner.graph, planner.graph.roots[0].row)
  const paths = planner.paths
  const path = paths.find((p) =>
    p.rows.some(
      (row) =>
        tree.has(row) && paths.some((q) => q !== p && q.pick.join(':') === p.pick.join(':') && q.rows.includes(row)),
    ),
  )!
  const siblings = paths.filter((q) => q.pick.join(':') === path.pick.join(':'))
  const row = path.rows.find((i) => tree.has(i) && siblings.filter((q) => q.rows.includes(i)).length > 1)!
  const picks = [...tree.pathTo(row)!, path.pick]
  const run = planRun(planner, { kind: 'confirmed', root: 0, picks }, '')
  const g = createGuide(manifest, sections, 'en', false, planner, run.status, run.scope)
  const walked = new Set(
    sections.flatMap((s) =>
      g
        .edges(s)
        .filter((e) => e.walked)
        .map(({ edge }) => edge.from + '>' + edge.to),
    ),
  )
  const candidates = siblings.filter((p) => p.rows.includes(row))
  const actual = candidates.filter((p) =>
    p.via.every(([id, pass]) => {
      const { basis, yesPass } = g.stages.get(id)!.step
      return 'menu' in basis && picks.some(([s, j]) => s === basis.menu && j === basis.index) === (pass === yesPass)
    }),
  )
  expect(actual).toHaveLength(1)
  for (const candidate of candidates) {
    const ids = pathNodes(candidate)
    expect(ids.slice(1).every((id, i) => walked.has(ids[i] + '>' + id))).toBe(candidate === actual[0])
  }
})

test('inferred #91 and #100 keep distinct arms when previewing #102 on the same row', async () => {
  await loadUi('en')
  const { planner, manifest, sections } = k
  function preview(join: string) {
    const run = planRun(planner, { kind: 'inferred', root: 0, prior: [], join, picks: [[join, 1]] }, '')
    expect(forward(planner.graph, run.scope!.rows).has(11668)).toBe(true)
    const g = createGuide(manifest, sections, 'en', false, planner, run.status, run.scope)
    return ['seen236+162930', 'seen236+219672'].map((id) =>
      semanticBlocks(g, g.nodes.get(id)!)
        .flatMap((block) => block.lines.flat())
        .flatMap((part) => (typeof part !== 'string' && part.id?.startsWith(id + ':') ? [part.id] : [])),
    )
  }
  expect(preview('seen166+261490')).toEqual([['seen236+162930:1'], ['seen236+219672:0']])
  expect(preview('seen236+14444')).toEqual([['seen236+162930:0'], ['seen236+219672:1']])
})
