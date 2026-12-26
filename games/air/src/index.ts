import { loadPublication } from '@key-guides/compiler'
import { air } from './policy.ts'

export * from './editorial.ts'
export * from './policy.ts'
export const loadAir = () => loadPublication(air)
