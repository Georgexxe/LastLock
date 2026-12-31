import { CATALOG } from './catalog'
import { ROLES, type Plan, type Role, type Team, type TeamId } from './types'

export const ROLE_LABELS: Record<Role, string> = {
  top: 'Top',
  jungle: 'Jungle',
  mid: 'Mid',
  bot: 'Bot',
  support: 'Support',
}

let counter = 0
/** Identity for a player slot. Unique within a plan; regenerated when a player is replaced. */
export function newPlayerId(team: TeamId, role: Role): string {
  counter += 1
  return `${team}-${role}-${Date.now().toString(36)}${counter.toString(36)}`
}

function emptyTeam(team: TeamId): Team {
  const players = {} as Team['players']
  for (const role of ROLES) players[role] = { id: newPlayerId(team, role), name: '', pool: [] }
  return { name: '', players, pins: {} }
}

/** A plan with no teams, no picks and no practice. Lanes to check are left for the coach to choose. */
export function emptyPlan(kind: Plan['kind']): Plan {
  return {
    schemaVersion: 2,
    title: '',
    kind,
    ruleset: 'hard-fearless',
    champions: CATALOG.map((champion) => ({ ...champion })),
    bestOf: 5,
    games: [],
    firstPick: 'them',
    ourSide: null,
    bans: { us: [], them: [] },
    picks: { us: [], them: [] },
    teams: { us: emptyTeam('us'), them: emptyTeam('them') },
    openRoles: { us: ['top', 'mid'], them: ['top', 'mid'] },
    lanesChecked: [],
    matchups: [],
    shortlist: [],
    drills: [],
    line: { fourth: null, reply: null, fifth: null },
    coachNote: '',
    source: { kind: 'manual', label: '' },
  }
}

export const teamName = (plan: Plan, team: TeamId): string =>
  plan.teams[team].name || (team === 'us' ? 'Our team' : 'Their team')

/** A player's name, or a plain description that reads correctly in the middle of a sentence. */
export const playerName = (plan: Plan, team: TeamId, role: Role): string =>
  plan.teams[team].players[role].name || `${team === 'us' ? 'our' : 'their'} ${ROLE_LABELS[role].toLowerCase()} player`

export const gameNumber = (plan: Plan): number => plan.games.length + 1

export function seriesScore(plan: Plan): Record<TeamId, number> {
  const score = { us: 0, them: 0 }
  for (const game of plan.games) score[game.winner] += 1
  return score
}
