import type { Problem, Side } from '../../src/engine/types'
import { ROLES, type MatchupStatus, type Role } from '../../src/domain/types'

type Pools = Partial<Record<Role, string[]>>

/** A small problem with the jungle, bot and support slots locked to one champion each unless `pools` says otherwise. */
export function problem(options: {
  us: Pools
  them: Pools
  lanes?: Role[]
  matchups?: Record<string, MatchupStatus>
  usLocked?: string[]
  themLocked?: string[]
  usPins?: Record<string, Role>
  extra?: string[]
}): Problem {
  const usLocked = options.usLocked ?? ['our-jungle', 'our-bot', 'our-support']
  const themLocked = options.themLocked ?? ['their-jungle', 'their-bot', 'their-support']
  const side = (own: string, pools: Pools, locked: string[], pins: Record<string, Role> = {}): Side => ({
    locked,
    pools: Object.fromEntries(ROLES.map((role) => [role, pools[role] ?? [`${own}-${role}`]])) as Side['pools'],
    pins,
  })
  const taken = new Set([...usLocked, ...themLocked])
  const all = [...Object.values(options.us), ...Object.values(options.them)].flat().concat(options.extra ?? [])
  return {
    available: [...new Set(all)].filter((champion) => !taken.has(champion)),
    us: side('our', options.us, usLocked, options.usPins),
    them: side('their', options.them, themLocked),
    lanes: options.lanes ?? ['top'],
    matchups: options.matchups ?? {},
  }
}

export const key = (pair: readonly string[]): string => [...pair].sort().join('+')

/** Deterministic pseudo-random numbers, so a failing case can be replayed from its seed. */
export function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
