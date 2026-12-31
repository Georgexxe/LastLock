import { availableChampions, toProblem } from '../domain/problem'
import {
  matchupKey,
  recordKey,
  type Assignment,
  type ChampionId,
  type Matchup,
  type MatchupStatus,
  type Plan,
  type Role,
  type TeamId,
} from '../domain/types'
import { Roster } from '../engine/roster'

/** Every change to a plan is one of these pure functions. Each returns a new plan and leaves the old one alone. */

/** Drops choices that the rest of the plan no longer allows. A blocked fourth pick is kept so the coach can see it. */
export function settle(plan: Plan): Plan {
  const { fourth, reply, fifth } = plan.line
  const free = new Set(availableChampions(plan))
  const replyHolds = reply !== null && fourth !== null && reply.every((c) => free.has(c) && c !== fourth) && reply[0] !== reply[1]
  let fifthHolds = false
  if (fifth && fourth && fifth.champion !== fourth && free.has(fifth.champion) && !(replyHolds && reply!.includes(fifth.champion))) {
    const roster = new Roster(toProblem(plan).us)
    fifthHolds = roster.lineups([fourth, fifth.champion]).some((lineup) => sameLineup(lineup, fifth.assignment))
  }
  if ((replyHolds || !reply) && (fifthHolds || !fifth)) return plan
  return { ...plan, line: { fourth, reply: replyHolds ? reply : null, fifth: fifthHolds ? fifth : null } }
}

export const sameLineup = (a: Assignment, b: Assignment): boolean =>
  (Object.keys(a) as Role[]).every((role) => a[role] === b[role])

export function takeFourth(plan: Plan, fourth: ChampionId): Plan {
  const reply = plan.line.reply?.includes(fourth) ? null : plan.line.reply
  return settle({ ...plan, line: { fourth, reply, fifth: null } })
}

export const takeReply = (plan: Plan, reply: [ChampionId, ChampionId] | null): Plan =>
  settle({ ...plan, line: { ...plan.line, reply, fifth: null } })

export const takeFifth = (plan: Plan, champion: ChampionId, assignment: Assignment): Plan =>
  settle({ ...plan, line: { ...plan.line, fifth: { champion, assignment } } })

export const clearFifth = (plan: Plan): Plan => ({ ...plan, line: { ...plan.line, fifth: null } })

export function setInPool(plan: Plan, team: TeamId, role: Role, champion: ChampionId, included: boolean): Plan {
  const { pool } = plan.teams[team].players[role]
  if (pool.includes(champion) === included) return plan
  const next = included ? [...pool, champion] : pool.filter((id) => id !== champion)
  return settle(withPlayer(plan, team, role, { pool: next }))
}

export function withPlayer(plan: Plan, team: TeamId, role: Role, change: Partial<Plan['teams']['us']['players']['top']>): Plan {
  const target = plan.teams[team]
  const replacement = team === 'us' && change.id !== undefined && target.players[role].id !== change.id
  return {
    ...plan,
    ...(replacement ? {
      drills: plan.drills.filter((item) => item.role !== role),
      shortlist: plan.shortlist.filter((item) => item.role !== role),
    } : {}),
    teams: {
      ...plan.teams,
      [team]: { ...target, players: { ...target.players, [role]: { ...target.players[role], ...change } } },
    },
  }
}

export function setPin(plan: Plan, team: TeamId, champion: ChampionId, role: Role | null): Plan {
  const pins = { ...plan.teams[team].pins }
  if (role) pins[champion] = role
  else delete pins[champion]
  return settle({ ...plan, teams: { ...plan.teams, [team]: { ...plan.teams[team], pins } } })
}

export function setMatchup(plan: Plan, matchup: Matchup, status: MatchupStatus, note?: string): Plan {
  const playerId = plan.teams.us.players[matchup.role].id
  const key = recordKey({ ...matchup, playerId })
  const index = plan.matchups.findIndex((record) => recordKey(record) === key)
  const before = plan.matchups[index]
  const record = { role: matchup.role, ours: matchup.ours, theirs: matchup.theirs, playerId, status, note: note ?? before?.note ?? '' }
  const matchups = index < 0 ? [...plan.matchups, record] : plan.matchups.map((m, i) => (i === index ? record : m))
  return { ...plan, matchups }
}

export function findRecord(plan: Plan, matchup: Matchup) {
  const playerId = plan.teams.us.players[matchup.role].id
  const key = matchupKey(matchup)
  return plan.matchups.find((record) => record.playerId === playerId && matchupKey(record) === key)
}

export function toggleShortlist(plan: Plan, matchup: Matchup, included: boolean): Plan {
  const rest = plan.shortlist.filter((entry) => matchupKey(entry) !== matchupKey(matchup))
  return { ...plan, shortlist: included ? [...rest, { role: matchup.role, ours: matchup.ours, theirs: matchup.theirs }] : rest }
}

/** Records a drill for scrims. It never changes what the player is recorded as having practised. */
export function toggleDrill(plan: Plan, matchup: Matchup, included: boolean): Plan {
  const rest = plan.drills.filter((entry) => matchupKey(entry) !== matchupKey(matchup))
  return { ...plan, drills: included ? [...rest, { role: matchup.role, ours: matchup.ours, theirs: matchup.theirs, note: '' }] : rest }
}

/** Seen from the other bench: teams, picks, bans, results and pools change places. Practice belongs to our players only. */
export function switchSeats(plan: Plan): Plan {
  const flip = <T,>(both: Record<TeamId, T>): Record<TeamId, T> => ({ us: both.them, them: both.us })
  return {
    ...plan,
    firstPick: plan.firstPick === 'us' ? 'them' : 'us',
    ourSide: plan.ourSide === null ? null : plan.ourSide === 'blue' ? 'red' : 'blue',
    games: plan.games.map((game) => ({ winner: game.winner === 'us' ? 'them' : 'us', picks: flip(game.picks) })),
    bans: flip(plan.bans),
    picks: flip(plan.picks),
    teams: flip(plan.teams),
    openRoles: flip(plan.openRoles),
    matchups: [],
    shortlist: [],
    drills: [],
    line: { fourth: null, reply: null, fifth: null },
  }
}
