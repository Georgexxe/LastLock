import { emptyPlan, newPlayerId } from '../domain/plan'
import { ROLES, type Champion, type Plan, type Role } from '../domain/types'
import type { Appearance } from '../data/matchHistory'
import { settle } from './edits'

/** One of their players, the role the coach has confirmed, and the champions the coach has accepted for them. */
export interface ScoutedPlayer {
  name: string
  role: Role
  champions: Champion[]
}

/**
 * Puts scouted champions on the board. With a plan already open they join it. Otherwise a new plan starts with the two
 * players most likely to trade lanes still to pick.
 */
export function boardFrom(team: string, players: readonly ScoutedPlayer[], options: { into: Plan | null; kind: Plan['kind']; madeUp: boolean }): Plan {
  const plan: Plan = structuredClone(options.into ?? emptyPlan(options.kind))
  if (!options.into) {
    plan.title = `Against ${team}${options.madeUp ? ', from made-up matches' : ''}`
    plan.teams.them.name = team
    const open = openRoles(players)
    plan.openRoles = { us: [...open], them: [...open] }
  }
  // Real match files are licensed. A plan that holds anything from them stays on this page and can't be saved.
  if (!options.madeUp) plan.source = { kind: 'licensed-local', label: 'Includes champions seen in licensed match history' }
  for (const { name, role, champions } of players) {
    const slot = plan.teams.them.players[role]
    if (slot.name && slot.name !== name) {
      slot.id = newPlayerId('them', role)
      slot.pool = []
    }
    slot.name = name
    for (const champion of champions) {
      if (!plan.champions.some((known) => known.id === champion.id)) plan.champions.push(champion)
      if (!slot.pool.includes(champion.id)) slot.pool.push(champion.id)
    }
  }
  return settle(plan)
}

/** The two roles whose players share the most accepted champions. Without a share, the first two with any. */
export function openRoles(players: readonly ScoutedPlayer[]): Role[] {
  const filled = players.filter((player) => player.champions.length > 0).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))
  let best: Role[] = []
  let most = 0
  filled.forEach((a, i) => filled.slice(i + 1).forEach((b) => {
    const shared = a.champions.filter((champion) => b.champions.some((other) => other.id === champion.id)).length
    if (shared > most) {
      most = shared
      best = [a.role, b.role]
    }
  }))
  if (best.length) return best
  const first = filled.slice(0, 2).map((player) => player.role)
  return ROLES.filter((role) => first.includes(role) || (first.length < 2 && role === (['top', 'mid'] as const).find((other) => !first.includes(other)))).slice(0, 2)
}

/** The last time a player used a champion. The date never breaks over two lines. */
export const lastDay = (entry: Appearance): string => dayWords(entry.lastSeen).replace(/ /g, '\u00a0')

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "21 Nov 2026", read from the date as written so a time zone can't move it. */
export function dayWords(at: string): string {
  const [year, month, day] = at.slice(0, 10).split('-').map(Number)
  return year && month && day ? `${day} ${MONTHS[month - 1]} ${year}` : at
}
