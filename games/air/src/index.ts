import { readFileSync } from 'node:fs'
import { compile } from '@key-guides/compiler'
import { air } from './policy.ts'
import type { Triple } from './editorial.ts'

export * from './editorial.ts'
export * from './policy.ts'
export const loadAir = () => compile(air)

export interface SkipCause {
  id: string
  symptom: Triple
  cause: Triple
  refs: { menu: string, pick?: number, label: Triple }[]
}

export interface SavePoint {
  id: string
  chapter: 'DREAM' | 'AIR'
  menu: string
  date: Triple
  title: Triple
  purpose: Triple
  branches: { label: Triple, pick: number, leadsTo: Triple }[]
}

export type Achievement = {
  id: string
  apiKey: string
  title: Triple
  description: Triple
  unlockHint: Triple
} & (
  | { hidden: true, marker: number, exitId: string }
  | { hidden: false, marker?: never, exitId?: never }
)

function readGuideData(filename: string) {
  const url = new URL('../../../data/steam/AIR/' + filename, import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8'))
}

export const loadSkipCauses = (): SkipCause[] => readGuideData('skip-causes.json')
export const loadSavePoints = (): SavePoint[] => readGuideData('save-points.json')
export const loadAchievements = (): Achievement[] => readGuideData('achievements.json')
