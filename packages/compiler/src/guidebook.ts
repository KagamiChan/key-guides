import { deepStrictEqual, ok } from 'node:assert/strict'
import { AchievementSchema, SavePointSchema, SkipCauseSchema, type SkipCause } from '@key-guides/model'
import type { Bundle } from './index.ts'

export function checkGuidebook(
  { cards, details, policy }: Bundle,
  input: {
    achievements: unknown
    savePoints: unknown
    skipCauses: unknown
  },
) {
  const achievements = AchievementSchema.array().parse(input.achievements)
  const savePoints = SavePointSchema.array().parse(input.savePoints)
  const skipCauses = SkipCauseSchema.array().parse(input.skipCauses)
  for (const records of [achievements, savePoints, skipCauses]) {
    ok(new Set(records.map((item) => item.id)).size === records.length, 'Duplicate guidebook ID')
  }

  ok(achievements.length === policy.achievementSchema.count, 'Achievement count mismatch')
  const linked = new Set<string>()
  for (const item of achievements) {
    ok(item.id === item.apiKey, `Achievement key mismatch at ${item.id}`)
    if (!item.hidden) continue
    const exit = cards[item.exitId]
    ok(exit?.semanticKind === 'ending', `Missing exit ${item.exitId}`)
    ok(exit.marker === item.marker && exit.achievement === item.apiKey, `Wrong achievement at ${item.exitId}`)
    linked.add(item.exitId)
  }
  for (const card of Object.values(cards)) {
    if (card.semanticKind === 'ending' && card.marker !== null) ok(linked.has(card.id), `Unlinked exit ${card.id}`)
  }

  function menuAt(id: string) {
    const card = cards[id]
    ok(card?.semanticKind === 'choice-menu', `Missing menu ${id}`)
    return card
  }
  function checkLabel({ menu, pick, label }: SkipCause['refs'][number]) {
    const card = menuAt(menu)
    if (pick !== undefined) ok(pick < card.children.length, `Invalid pick ${menu}/${pick}`)
    const expected = pick === undefined ? details.notes[menu]!.title : details.anchors[menu]!.options[pick]
    deepStrictEqual(label, expected, `Wrong label at ${menu}/${pick ?? 'title'}`)
  }
  for (const save of savePoints) {
    const menu = menuAt(save.menu)
    ok(
      policy.chapters.some((ch) => ch.id === save.chapter && ch.sections.includes(menu.section)),
      `Wrong chapter at ${save.id}`,
    )
    ok(save.branches.length === menu.children.length, `Wrong branch count at ${save.id}`)
    save.branches.forEach((branch, index) => {
      checkLabel({ menu: save.menu, ...branch })
      ok(branch.pick === index, `Wrong branch order at ${save.id}`)
    })
  }
  for (const { id, refs } of skipCauses) {
    if (policy.excludedSkipSites?.includes(id)) {
      ok(!refs.length, `Unexpected links at excluded menu ${id}`)
      continue
    }
    const kind = cards[id]?.semanticKind
    ok(kind === 'choice-menu' || kind === 'condition', `Unknown skip cause ${id}`)
    ok(refs.length, `Missing references at ${id}`)
    refs.forEach(checkLabel)
  }
  return { skipCauses, savePoints, achievements }
}
