import { availableChampions } from '../domain/problem'
import { playerName } from '../domain/plan'
import { matchupKey, ROLES, type Matchup, type Plan, type Role, type TeamId } from '../domain/types'
import { errorsIn, type Issue } from '../domain/validate'
import { capital, lane } from './language'

/** A place on the board that the coach can open and fill in. */
export type Spot =
  | { on: 'slot'; team: TeamId; role: Role }
  | { on: 'lane'; role: Role }
  | { on: 'series' | 'history' | 'draft' | 'open' | 'files' }

export const sameSpot = (a: Spot | null, b: Spot | null): boolean => JSON.stringify(a) === JSON.stringify(b)

export interface Step {
  /** Where to go. Null when nothing is left to do. */
  spot: Spot | null
  /** Asked on the board, in the words a coach would use out loud. */
  question: string
  /** The same step as a short button label. */
  label: string
  /** Taking this step also switches the lane on for checking. */
  check?: Role
}

/** Where the control for an issue lives on the board. */
export function spotFor(issue: Issue, plan: Plan): Spot {
  const [kind, team, role] = issue.field.split('.')
  if (kind === 'pool') return { on: 'slot', team: team as TeamId, role: role as Role }
  if (kind === 'open') return { on: 'open' }
  if (issue.section === 'history') return { on: 'history' }
  if (issue.section === 'series') return { on: 'series' }
  if (issue.section === 'draft' || kind === 'picks') return { on: 'draft' }
  return { on: 'lane', role: plan.lanesChecked[0] ?? likelyLane(plan) }
}

const WHERE: Record<Role, string> = { top: 'in top lane', jungle: 'in the jungle', mid: 'in mid lane', bot: 'in bot lane', support: 'at support' }

/** The first thing still missing, in the order a coach would fill in a draft. */
export function nextStep(plan: Plan, issues: readonly Issue[]): Step {
  const errors = errorsIn(issues)
  const broken = errors.find((issue) => issue.level === 'error')
  if (broken) return { spot: spotFor(broken, plan), question: 'Something doesn’t add up yet.', label: 'Show the problem' }
  const issue = errors[0]
  if (issue) {
    const spot = spotFor(issue, plan)
    switch (spot.on) {
      case 'slot': {
        const player = playerName(plan, spot.team, spot.role)
        return {
          spot,
          question: spot.team === 'us' ? `What has ${player} prepared?` : `What could ${player} show?`,
          label: capital(player),
        }
      }
      case 'history':
        return { spot, question: 'Which champions are already gone?', label: 'Earlier games' }
      case 'draft':
        return issue.section === 'players'
          ? { spot, question: issue.message.replace(/^Say who took/, 'Who took').replace(/\.$/, '?'), label: 'Bans and picks' }
          : { spot, question: 'What’s been banned and picked so far?', label: 'Bans and picks' }
      case 'open':
        return { spot, question: 'Which roles are still open?', label: 'Open roles' }
      default:
        return { spot, question: 'Something is still missing.', label: 'Show me' }
    }
  }
  if (plan.lanesChecked.length === 0) {
    const role = likelyLane(plan)
    return { spot: { on: 'lane', role }, question: 'Which lane could catch us out?', label: `Check ${lane(role)}`, check: role }
  }
  const waiting = plan.lanesChecked.find((role) => {
    const cells = laneMatchups(plan, role)
    return cells.length > 0 && cells.every((cell) => cell.status === 'unknown')
  })
  if (waiting) return { spot: { on: 'lane', role: waiting }, question: `How ready are we ${WHERE[waiting]}?`, label: `${capital(lane(waiting))} matchups` }
  return { spot: null, question: 'The board is set. Ready to rehearse?', label: '' }
}

/** The lane most likely to matter: where their players share a champion, and otherwise the first one both teams have open. */
export function likelyLane(plan: Plan): Role {
  const roles = checkableRoles(plan)
  const them = plan.teams.them.players
  const shared = roles.filter((role) => ROLES.some((other) => other !== role && them[other].pool.some((id) => them[role].pool.includes(id))))
  return shared[0] ?? roles[0] ?? 'top'
}

/** A lane can be checked when both teams still have someone to place there. */
export const checkableRoles = (plan: Plan): Role[] =>
  plan.kind === 'quick' ? ROLES.filter((role) => plan.openRoles.us.includes(role) && plan.openRoles.them.includes(role)) : [...ROLES]

export interface LaneMatchup extends Matchup {
  status: 'prepared' | 'unprepared' | 'unknown'
}

/** Every matchup that could still happen in a lane, with what the coach has said about it. */
export function laneMatchups(plan: Plan, role: Role): LaneMatchup[] {
  const { ours, theirs } = laneChampions(plan, role)
  const player = plan.teams.us.players[role].id
  const known = new Map(plan.matchups.filter((record) => record.playerId === player).map((record) => [matchupKey(record), record.status]))
  return ours.flatMap((a) => theirs.filter((b) => a !== b).map((b) => ({ role, ours: a, theirs: b, status: known.get(matchupKey({ role, ours: a, theirs: b })) ?? 'unknown' })))
}

/** Who each side could still have in a lane, without anyone who is gone. */
export function laneChampions(plan: Plan, role: Role): { ours: string[]; theirs: string[] } {
  const free = new Set(availableChampions(plan))
  const inPlay = (team: TeamId) => plan.teams[team].players[role].pool.filter((id) => free.has(id) || plan.picks[team].includes(id))
  return { ours: inPlay('us'), theirs: inPlay('them') }
}
