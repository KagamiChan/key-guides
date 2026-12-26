import { expect, it } from 'vitest'
import {
  AchievementSchema,
  EditorialBundleSchema,
  SavePointSchema,
  SkipCauseSchema,
  catalogSchema,
  localized,
} from './index.ts'

const title = ['车站', 'Station', '駅']
const menu = 'seen001+23'
const ref = { menu, label: title }
const skip = { id: 'gate/seen002+53/0', symptom: title, cause: title, refs: [ref, { ...ref, pick: 0 }] }
const branch = { label: title, pick: 0, leadsTo: title }
const save = { id: 'first', chapter: 'common', menu, date: title, title, purpose: title, branches: [branch] }
const achievement = {
  id: 'gallery',
  apiKey: 'ACHIEVEMENT_012',
  hidden: false,
  title,
  description: title,
  unlockHint: title,
}
const sections = [{ heading: title, body: title }]
const entry = { date: '2000-09-08', tag: 'game', title, summary: title }
const edition = { title, summary: title, features: [title], url: 'https://store.steampowered.com/' }
const editorial = {
  intro: sections,
  timeline: [entry],
  staff: [{ name: title, role: title }],
  editions: [edition],
  about: { sections, verification: [{ label: title, value: title }] },
}

it('preserves excluded predecessor offsets alongside a reviewed prompt', () => {
  const { anchors } = catalogSchema.shape
  const anchor = {
    build: 1,
    date: '01-01',
    options: [title, title],
    prompt: title,
    promptOffsets: [12],
    excludedPromptOffsets: [0, 8],
  }
  expect(anchors.parse({ [menu]: anchor })).toEqual({ [menu]: anchor })
  for (const offset of [-1, 1.5, '0']) {
    expect(anchors.safeParse({ [menu]: { ...anchor, excludedPromptOffsets: [offset] } }).success).toBe(false)
  }
})

it('keeps zero-based picks distinct from references to a whole menu', () => {
  expect(SkipCauseSchema.parse(skip).refs).toEqual(skip.refs)
  expect(SkipCauseSchema.parse({ ...skip, id: menu, refs: [] }).id).toBe(menu)
  expect(SavePointSchema.parse(save).branches[0]?.pick).toBe(0)
  for (const pick of [-1, 1.5, '0']) {
    expect(SkipCauseSchema.safeParse({ ...skip, refs: [{ ...ref, pick }] }).success).toBe(false)
    expect(SavePointSchema.safeParse({ ...save, branches: [{ ...branch, pick }] }).success).toBe(false)
  }
  expect(SkipCauseSchema.safeParse({ ...skip, refs: [{ ...ref, menu: skip.id }] }).success).toBe(false)
  expect(SavePointSchema.safeParse({ ...save, branches: [] }).success).toBe(false)
  expect(SavePointSchema.safeParse({ ...save, menu: 'seen001/23' }).success).toBe(false)
})

it('requires a complete link for story achievements and keeps other unlocks independent', () => {
  const story = { ...achievement, apiKey: 'ACHIEVEMENT_001', marker: 1, exitId: menu, hidden: true }
  expect(AchievementSchema.parse(achievement)).toEqual(achievement)
  expect(AchievementSchema.parse(story)).toEqual(story)
  expect(AchievementSchema.safeParse({ ...achievement, hidden: true }).success).toBe(false)
  expect(AchievementSchema.safeParse({ ...story, hidden: false }).success).toBe(false)
  for (const change of [{ marker: 0 }, { marker: undefined }, { exitId: undefined }, { apiKey: '1' }, { hidden: 1 }]) {
    expect(AchievementSchema.safeParse({ ...story, ...change }).success).toBe(false)
  }
})

it('requires structured editorial content and safe store links', () => {
  expect(localized(EditorialBundleSchema.parse(editorial).intro[0]!.heading).ja).toBe('駅')
  for (const change of [
    { timeline: [{ ...entry, tag: 'unknown' }] },
    { timeline: [{ ...entry, date: '2001-02-29' }] },
    { editions: [{ ...edition, url: 'javascript:alert(1)' }] },
    { staff: [{ name: title }] },
    { about: { sections, verification: [] } },
    { intro: [{ ...sections[0], extra: true }] },
  ])
    expect(EditorialBundleSchema.safeParse({ ...editorial, ...change }).success).toBe(false)
})

const source = { label: title, url: 'https://example.org/catalog' }
const manual = { label: title, url: 'https://store.steampowered.com/manual/123/', kind: 'manual' }
const group = {
  id: 'cast',
  title,
  scope: title,
  columns: [title, title],
  sources: [source],
  rows: [{ role: title, name: title, note: title, sources: [source] }],
}
const comparison = { feature: title, steam: title, switch: title, legacy: title }
const extended = {
  ...editorial,
  timelineScope: title,
  timeline: ['game', 'pc', 'steam', 'anime', 'media', 'release', 'console'].map((tag) => ({ ...entry, tag, source })),
  staffGroups: [group],
  editions: [
    {
      ...edition,
      links: [
        { ...source, kind: 'store', url: 'https://store.steampowered.com/app/123/' },
        manual,
        { ...source, kind: 'official' },
      ],
    },
  ],
  comparisonRows: [comparison],
  about: {
    ...editorial.about,
    sources: [source],
    licenses: [{ ...source, value: title }],
    errata: { body: title, template: title, link: source },
  },
}

it('preserves cited milestones, credit tables, edition actions, comparison and About blocks', () => {
  expect(EditorialBundleSchema.parse(extended)).toEqual(extended)
})

it('checks translations, group identities and destinations in optional editorial blocks', () => {
  const missing = title.slice(0, 2)
  const unsafe = { ...source, url: 'javascript:alert(1)' }
  for (const change of [
    { timeline: [{ ...entry, source: unsafe }] },
    { staffGroups: [group, group] },
    { staffGroups: [{ ...group, rows: [] }] },
    { staffGroups: [{ ...group, rows: [{ name: title, role: title, note: missing }] }] },
    { comparisonRows: [{ ...comparison, legacy: missing }] },
    { about: { ...extended.about, licenses: [{ label: title, value: missing }] } },
    { about: { ...extended.about, errata: { body: title, link: unsafe } } },
    { about: { ...extended.about, sources: [{ label: title }] } },
  ])
    expect(EditorialBundleSchema.safeParse({ ...extended, ...change }).success).toBe(false)
  for (const link of [
    unsafe,
    { ...manual, url: 'broken' },
    { ...manual, kind: 'store' },
    { ...manual, url: 'https://store.steampowered.com/app/123/' },
    { ...manual, kind: 'shop' },
  ]) {
    const editions = [{ ...edition, links: [link] }]
    expect(EditorialBundleSchema.safeParse({ ...extended, editions }).success).toBe(false)
  }
})

it('rejects unknown fields and missing, blank or extra translations', () => {
  for (const [schema, record] of [
    [SkipCauseSchema, skip],
    [SavePointSchema, save],
    [AchievementSchema, achievement],
    [EditorialBundleSchema, editorial],
  ] as const) {
    expect(schema.safeParse({ ...record, extra: true }).success).toBe(false)
  }
  for (const invalid of [title.slice(0, 2), ['车站', '  ', '駅'], [...title, 'extra']]) {
    expect(SkipCauseSchema.safeParse({ ...skip, symptom: invalid }).success).toBe(false)
    expect(SavePointSchema.safeParse({ ...save, date: invalid }).success).toBe(false)
    expect(AchievementSchema.safeParse({ ...achievement, title: invalid }).success).toBe(false)
    expect(EditorialBundleSchema.safeParse({ ...editorial, staff: [{ name: title, role: invalid }] }).success).toBe(
      false,
    )
  }
})
