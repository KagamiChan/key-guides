import { useEffect, useState } from 'react'
import { atom, useAtom } from 'jotai'
import {
  pick,
  index,
  replay,
  backward,
  forward,
  type Progress,
  type PlannerArtifact,
  type PickStep,
} from '@key-guides/core'
import { z } from 'zod'
import type { Status } from './model.ts'
type History = Progress['history']
const historySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({ kind: z.enum(['confirmed', 'inferred']), root: index, picks: z.array(pick) }),
])
type State = {
  history: History
  goal: string
  checklist: ReadonlySet<string>
  pin: string
  conflict?: History
  error: boolean
  ready: boolean
}
const initial: State = {
  history: { kind: 'unknown' },
  goal: '',
  checklist: new Set(),
  pin: '',
  error: false,
  ready: false,
}
function parse(value: string | null): History {
  return value === null ? { kind: 'unknown' } : historySchema.parse(JSON.parse(value))
}
function same(a: History, b: History) {
  return JSON.stringify(a) === JSON.stringify(b)
}
// Independent keys keep changes to unrelated checklist items and pins commutative.
export function useProgress(game: string, hash: string, section: string) {
  const [store] = useState(() => atom(initial))
  const [state, set] = useAtom(store)
  const prefix = 'key-guides:' + game + ':' + hash + ':'
  const pinKey = 'pin:' + section
  useEffect(() => {
    function read() {
      try {
        const checked = prefix + 'check:'
        const checklist = new Set(
          Object.keys(localStorage)
            .filter((k) => k.startsWith(checked) && localStorage.getItem(k) === '1')
            .map((k) => k.slice(checked.length)),
        )
        const history = parse(localStorage.getItem(prefix + 'history'))
        set((s) => ({
          ...s,
          ready: true,
          history,
          checklist,
          goal: localStorage.getItem(prefix + 'goal') ?? '',
          pin: localStorage.getItem(prefix + pinKey) ?? '',
        }))
      } catch {
        set((s) => ({ ...s, ready: true, error: true }))
      }
    }
    read()
    function sync(event: StorageEvent) {
      if (event.key === null) {
        read()
        return
      }
      if (!event.key.startsWith(prefix)) return
      const key = event.key.slice(prefix.length)
      try {
        const value = localStorage.getItem(event.key)
        if (key === 'history') {
          const incoming = parse(value),
            previous = parse(event.oldValue)
          set((s) =>
            same(s.history, incoming)
              ? { ...s, conflict: undefined }
              : same(s.history, previous) && !s.conflict
                ? { ...s, history: incoming }
                : { ...s, conflict: incoming },
          )
        } else if (key === pinKey) set((s) => ({ ...s, pin: value ?? '' }))
        else if (key === 'goal') set((s) => ({ ...s, goal: value ?? '' }))
        else if (key.startsWith('check:'))
          set((s) => ({ ...s, checklist: toggle(s.checklist, key.slice(6), value === '1') }))
      } catch {
        set((s) => ({ ...s, error: true }))
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [prefix, pinKey, set])
  function write(key: string, value: string) {
    try {
      if (value) localStorage.setItem(prefix + key, value)
      else localStorage.removeItem(prefix + key)
    } catch {
      set((s) => ({ ...s, error: true }))
    }
  }
  function history(next: History, force = false) {
    if (!force && !state.error) {
      try {
        const saved = parse(localStorage.getItem(prefix + 'history'))
        if (!same(saved, state.history)) {
          set((s) => ({ ...s, conflict: saved }))
          return
        }
      } catch {
        set((s) => ({ ...s, error: true }))
      }
    }
    write('history', JSON.stringify(next))
    set((s) => ({ ...s, history: next, conflict: undefined }))
  }
  return {
    ...state,
    update: history,
    setPin(pin: string) {
      write(pinKey, pin)
      set((s) => ({ ...s, pin }))
    },
    setGoal(goal: string) {
      write('goal', goal)
      set((s) => ({ ...s, goal }))
    },
    check(id: string, checked: boolean) {
      write('check:' + id, checked ? '1' : '')
      set((s) => ({ ...s, checklist: toggle(s.checklist, id, checked) }))
    },
  }
}
function toggle(set: ReadonlySet<string>, id: string, checked: boolean) {
  const next = new Set(set)
  if (checked) next.add(id)
  else next.delete(id)
  return next
}
export type ProgressStore = ReturnType<typeof useProgress>
export function planRun(p: PlannerArtifact, history: History, goal: string) {
  const status = new Map<string, Status>()
  const traversed = new Set<string>()
  if (history.kind === 'unknown') return { status, traversed }
  try {
    const current = replay(p.graph, history.root, history.picks, p.handoff)
    let row = p.graph.roots[history.root].row
    for (const [id, index] of history.picks) {
      const option = id + ':' + index
      row = p.graph.rows[row].children[index]
      traversed.add(id + '>' + option)
      traversed.add(option + '>' + p.graph.rows[row].site)
    }
    const solver = goal ? backward(p.graph, goal) : undefined
    if (solver)
      p.graph.rows[row].children.forEach((_, i) => status.set(current.site + ':' + i, solver.classify(row, i)))
    return { current, status, traversed, plan: solver?.plan(row) }
  } catch {
    return { status, traversed, invalid: true }
  }
}
export function inferPath(p: PlannerArtifact, root: number, menu: string): PickStep[] | undefined {
  const tree = forward(p.graph, p.graph.roots[root].row)
  const row = tree.queue.find((i) => p.graph.rows[i].site === menu)
  if (row !== undefined) return tree.pathTo(row)
}
