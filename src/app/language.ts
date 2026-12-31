import type { PairSummary, FourthResult, Verdict } from '../engine/types'
import { ROLE_LABELS } from '../domain/plan'
import { joinWords, Names } from '../domain/names'
import { ROLES, type Assignment, type ChampionId, type Matchup, type Role } from '../domain/types'
import { isAnonymous } from '../domain/problem'

/** All result wording lives here, so a coach reads the same words for the same thing everywhere. */

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export const count = (n: number): string => NUMBERS[n] ?? String(n)
export const Count = (n: number): string => capital(count(n))
export const uncapital = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
export const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`
export const lane = (role: Role): string => ROLE_LABELS[role].toLowerCase()

export function verdictHeadline(result: PairSummary, names: Names): string {
  switch (result.verdict) {
    case 'covered':
      return `${names.of(result.witnessFifth!)} covers every lineup they can show.`
    case 'split':
      return result.lineupCount === 2
        ? 'No single pick covers both lineups.'
        : `We have a pick for each of their ${count(result.lineupCount)} lineups, but no pick covers them all.`
    case 'uncovered':
      return 'One of their lineups leaves us without a prepared pick.'
    case 'fails-either-way':
      return 'No single pick can cover every lineup, whatever the missing matchups turn out to be.'
    case 'check':
      return result.missing.length === 1 ? 'One matchup needs checking first.' : `${Count(result.missing.length)} matchups need checking first.`
    case 'no-finish':
      return `They took ${names.list(result.taken)}. Nothing else finishes our draft.`
    case 'blocked-earlier':
      return 'We couldn’t finish this draft even before they picked.'
    case 'no-lineup':
      return 'This pair doesn’t fit the champions you expect from them.'
    case 'not-checked':
      return `${capital(plural(result.finishes.length, 'champion'))} can still finish our draft.`
  }
}

export const VERDICT_SHORT: Record<Verdict, string> = {
  covered: 'One pick covers it',
  split: 'A pick for each lineup, none for all',
  uncovered: 'A lineup with no prepared pick',
  'fails-either-way': 'No pick can cover it',
  check: 'Needs checking',
  'no-finish': 'No champion left to finish',
  'blocked-earlier': 'Already stuck before their picks',
  'no-lineup': 'Doesn’t fit their players',
  'not-checked': 'Availability only',
}

export function lineupWords(lanes: Partial<Record<Role, ChampionId>>, names: Names): string {
  return ROLES.filter((role) => lanes[role]).map((role) => `${names.of(lanes[role]!)} ${lane(role)}`).join(', ')
}

export const matchupWords = (m: Matchup, names: Names): string => `${names.of(m.ours)} against ${names.of(m.theirs)}`

export function fullLineup(assignment: Assignment, names: Names, only?: readonly Role[]): string {
  return ROLES.filter((role) => (!only || only.includes(role)) && !isAnonymous(assignment[role]))
    .map((role) => `${names.of(assignment[role])} ${lane(role)}`)
    .join(', ')
}

/** Why a fourth pick can't be completed, in words. */
export function obstacleWords(result: FourthResult, names: Names): string {
  const { obstacle } = result
  if (!obstacle) return ''
  if (obstacle.kind === 'crowded') {
    return `${names.list(obstacle.champions)} can only go ${joinWords(obstacle.roles.map(lane), 'or')}, so they can’t all be on our team.`
  }
  return `Nobody is left for ${joinWords(obstacle.roles.map(lane), 'or')}. Every champion that player has is gone.`
}

/** How many of their pairs one of our picks covers. A trial says what would be true, never what is. */
export function coverageWords({ covered, pairs }: FourthResult, trial = false): string {
  const total = pairs.length
  if (total === 0) return 'No pair fits the champions you expect from them'
  const have = trial ? 'would have' : covered === 0 || covered === 1 || total === 1 ? 'has' : 'have'
  if (covered === 0) return `None of their ${total} pairs ${have} a prepared answer`
  if (covered === total) return `${total === 1 ? 'Their only pair' : `All ${total} of their pairs`} ${have} a prepared answer`
  return `${covered} of their ${total} pairs ${have} a prepared answer`
}
