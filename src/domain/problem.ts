import type { Problem, Side } from '../engine/types'
import { matchupKey, ROLES, TEAMS, type ChampionId, type Plan, type Role, type TeamId } from './types'

/** Stand-in for a locked champion the coach chose not to name in a quick rehearsal. */
export const anonymousPick = (team: TeamId, role: Role): ChampionId => `locked:${team}:${role}`
export const isAnonymous = (champion: ChampionId): boolean => champion.startsWith('locked:')

/** Champions used in an earlier game by either team. Under Hard Fearless both teams lose them for the series. */
export function usedEarlier(plan: Plan): Map<ChampionId, number> {
  const used = new Map<ChampionId, number>()
  plan.games.forEach((game, index) => {
    for (const champion of [...game.picks.us, ...game.picks.them]) {
      if (!used.has(champion)) used.set(champion, index + 1)
    }
  })
  return used
}

/** Champions still free for the last four picks. Bans count for the current game only. */
export function availableChampions(plan: Plan): ChampionId[] {
  const gone = new Set<ChampionId>([...usedEarlier(plan).keys(), ...plan.picks.us, ...plan.picks.them])
  for (const ban of [...plan.bans.us, ...plan.bans.them]) if (ban) gone.add(ban)
  const free = new Set(plan.champions.map((champion) => champion.id).filter((id) => !gone.has(id)))
  // Listed in the order the coach entered them, ours first, so options read the way the plan does.
  const entered = TEAMS.flatMap((team) => ROLES.flatMap((role) => plan.teams[team].players[role].pool)).filter((id) => free.has(id))
  return [...new Set([...entered, ...free])]
}

/** Turns a validated plan into engine input. Names, notes, sources and map side are left behind. */
export function toProblem(plan: Plan): Problem {
  const matchups: Problem['matchups'] = {}
  for (const record of plan.matchups) {
    // A record belongs to the player who did the practice, so a substitute starts with nothing recorded.
    if (plan.teams.us.players[record.role].id === record.playerId) matchups[matchupKey(record)] = record.status
  }
  return {
    available: availableChampions(plan),
    us: side(plan, 'us'),
    them: side(plan, 'them'),
    lanes: ROLES.filter((role) => plan.lanesChecked.includes(role)),
    matchups,
  }
}

function side(plan: Plan, team: TeamId): Side {
  const { players, pins } = plan.teams[team]
  const pools = {} as Side['pools']
  if (plan.kind === 'quick') {
    const locked: ChampionId[] = []
    for (const role of ROLES) {
      if (plan.openRoles[team].includes(role)) pools[role] = [...players[role].pool]
      else {
        const stand = anonymousPick(team, role)
        locked.push(stand)
        pools[role] = [stand]
      }
    }
    return { locked, pools, pins: { ...pins } }
  }
  for (const role of ROLES) pools[role] = [...players[role].pool]
  return { locked: [...plan.picks[team]], pools, pins: { ...pins } }
}
