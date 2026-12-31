import { ROLES, type Assignment, type ChampionId, type Role } from '../domain/types'
import type { Obstacle, Side } from './types'

const ROLE_COUNT = ROLES.length
const ALL_ROLES = (1 << ROLE_COUNT) - 1

/**
 * Finds every way a team's five champions can be given to its five players.
 *
 * Each champion carries a five-bit mask of the roles it may take. Lineups are found by depth-first search over
 * champions, which backtracks, so an early pick that has to move to make room always gets the chance to.
 */
export class Roster {
  private readonly masks = new Map<ChampionId, number>()
  private readonly cache = new Map<string, Assignment[]>()

  constructor(private readonly side: Side) {
    ROLES.forEach((role, index) => {
      for (const champion of side.pools[role]) {
        this.masks.set(champion, (this.masks.get(champion) ?? 0) | (1 << index))
      }
    })
    for (const [champion, role] of Object.entries(side.pins)) {
      const mask = this.masks.get(champion)
      if (mask !== undefined) this.masks.set(champion, mask & (1 << ROLES.indexOf(role)))
    }
  }

  /** Bit mask of the roles a champion may take. Zero when nobody plays it. */
  mask(champion: ChampionId): number {
    return this.masks.get(champion) ?? 0
  }

  playable(): ChampionId[] {
    return [...this.masks].filter(([, mask]) => mask !== 0).map(([champion]) => champion)
  }

  /**
   * Every full assignment of the locked champions plus `added`. The list is complete whatever the order of `added`;
   * the order only decides which arrangement is listed first.
   */
  lineups(added: readonly ChampionId[]): Assignment[] {
    const key = added.join('>')
    let found = this.cache.get(key)
    if (!found) {
      found = this.search([...this.side.locked, ...added])
      this.cache.set(key, found)
    }
    return found
  }

  canField(added: readonly ChampionId[]): boolean {
    return this.lineups(added).length > 0
  }

  private search(champions: ChampionId[]): Assignment[] {
    if (champions.length !== ROLE_COUNT || new Set(champions).size !== ROLE_COUNT) return []
    const masks = champions.map((champion) => this.mask(champion))
    if (masks.some((mask) => mask === 0)) return []
    const out: Assignment[] = []
    const chosen: number[] = new Array<number>(ROLE_COUNT).fill(-1)
    // Place the two newest picks first, so the first lineup listed puts the first of them in its first possible lane.
    const locked = this.side.locked.length
    const order = champions.map((_, index) => index)
    order.sort((a, b) => ((a - locked + ROLE_COUNT) % ROLE_COUNT) - ((b - locked + ROLE_COUNT) % ROLE_COUNT))
    const place = (step: number, free: number): void => {
      if (step === ROLE_COUNT) {
        const lineup = {} as Assignment
        chosen.forEach((championIndex, roleIndex) => {
          lineup[ROLES[roleIndex]!] = champions[championIndex]!
        })
        out.push(lineup)
        return
      }
      const championIndex = order[step]!
      const options = masks[championIndex]! & free
      for (let roleIndex = 0; roleIndex < ROLE_COUNT; roleIndex++) {
        if (!(options & (1 << roleIndex))) continue
        chosen[roleIndex] = championIndex
        place(step + 1, free & ~(1 << roleIndex))
        chosen[roleIndex] = -1
      }
    }
    place(0, ALL_ROLES)
    return out
  }

  /** Explains why no champion can complete the locked champions plus `fourth`. */
  obstacle(fourth: ChampionId): Obstacle {
    const picks = [...this.side.locked, fourth]
    const crowded = this.crowded(picks)
    if (crowded) return crowded
    const open = new Set<Role>()
    const walk = (index: number, free: number): void => {
      if (index === picks.length) {
        ROLES.forEach((role, roleIndex) => {
          if (free & (1 << roleIndex)) open.add(role)
        })
        return
      }
      const options = this.mask(picks[index]!) & free
      for (let roleIndex = 0; roleIndex < ROLE_COUNT; roleIndex++) {
        if (options & (1 << roleIndex)) walk(index + 1, free & ~(1 << roleIndex))
      }
    }
    walk(0, ALL_ROLES)
    return { kind: 'empty-slot', roles: ROLES.filter((role) => open.has(role)) }
  }

  /** The smallest group of champions that share fewer roles than the group has members. */
  crowded(champions: readonly ChampionId[]): Extract<Obstacle, { kind: 'crowded' }> | null {
    let best: { champions: ChampionId[]; mask: number } | null = null
    for (let subset = 1; subset < 1 << champions.length; subset++) {
      const members = champions.filter((_, index) => subset & (1 << index))
      const mask = members.reduce((all, champion) => all | this.mask(champion), 0)
      if (bitCount(mask) < members.length && (!best || members.length < best.champions.length)) {
        best = { champions: members, mask }
      }
    }
    return best && { kind: 'crowded', champions: best.champions, roles: ROLES.filter((_, i) => best.mask & (1 << i)) }
  }
}

export function bitCount(value: number): number {
  let count = 0
  for (let rest = value; rest; rest &= rest - 1) count++
  return count
}
