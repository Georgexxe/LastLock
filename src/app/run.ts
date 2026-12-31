import { toProblem } from '../domain/problem'
import { matchupKey, pairKey, type Assignment, type ChampionId, type Matchup, type Plan, type Role } from '../domain/types'
import { Engine, withPractice } from '../engine/engine'
import type { OurAnswer, PairResult, TheirLineup } from '../engine/types'

type Pair = [ChampionId, ChampionId]

/** What the coach locked against one pair, before seeing their lanes. */
export interface Locked {
  champion: ChampionId
  assignment: Assignment
}

/**
 * One time through the end of a draft, with LastLock picking for the other team. It holds the coach's picks and nothing
 * about whether they were right: that is always worked out again from the plan.
 */
export interface Run {
  fourth: ChampionId
  /** The pairs in this round, in the order they are shown. */
  pairs: Pair[]
  /** Pairs already gone through in earlier rounds. */
  before: number
  /** Every pair they could take after this fourth pick. */
  total: number
  at: number
  /** One entry per pair. Null until the coach has locked a pick, or when there was none to lock. */
  picks: (Locked | null)[]
  /** Their lanes are on the board for the current pair. */
  shown: boolean
  /** Which of their lineups is on the board. Null means the one that answers the coach's pick worst. */
  lineup: string | null
  done: boolean
}

/** Pairs in one round. A coach with a long list can go through another round afterwards. */
export const ROUND = 8

/** Champions we could take fourth, in the order the coach entered them. */
export const fourthPicks = (plan: Plan): ChampionId[] => new Engine(toProblem(plan)).candidates()

/**
 * Chooses the pairs for a round. The pair already on the board comes first. A long list is cut to a mix of pairs with a
 * gap and pairs without one, in an order that doesn't say which is which.
 */
export function startRun(plan: Plan, fourth: ChampionId, before = 0): Run | null {
  const engine = new Engine(toProblem(plan))
  if (!engine.candidates().includes(fourth)) return null
  const result = engine.analyseFourth(fourth)
  if (result.finishesBefore.length === 0 || result.pairs.length === 0) return null
  const reply = plan.line.fourth === fourth ? plan.line.reply : null
  const first = reply && result.pairs.find(({ pair }) => pairKey(pair) === pairKey(reply))
  const rest = result.pairs.filter((entry) => entry !== first)
  let order = [...(first ? [first] : []), ...rest]
  if (order.length > ROUND) {
    const mixed = (entries: typeof rest) => [...entries].sort((a, b) => spread(a.pair) - spread(b.pair) || pairKey(a.pair).localeCompare(pairKey(b.pair)))
    const open = mixed(rest.filter((entry) => entry.verdict !== 'covered'))
    const covered = mixed(rest.filter((entry) => entry.verdict === 'covered'))
    // Five with a gap for every three without, until one kind runs out.
    const queue: typeof rest = []
    while (open.length || covered.length) queue.push(...open.splice(0, 5), ...covered.splice(0, 3))
    order = [...(first ? [first] : []), ...queue]
    const from = before % order.length
    const round = order.slice(from, from + ROUND)
    order = [...round.filter((entry) => entry === first), ...mixed(round.filter((entry) => entry !== first))]
  }
  const pairs = order.map((entry) => entry.pair)
  return { fourth, pairs, before, total: result.pairs.length, at: 0, picks: pairs.map(() => null), shown: false, lineup: null, done: false }
}

/** A steady shuffle, so the same plan always gives the same order. */
function spread(pair: Pair): number {
  let hash = 2166136261
  for (const letter of pairKey(pair)) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619)
  return hash >>> 0
}

export const lockIn = (run: Run, pick: Locked): Run =>
  run.picks[run.at] || run.done ? run : { ...run, picks: run.picks.map((entry, i) => (i === run.at ? pick : entry)) }

export const showLanes = (run: Run): Run => ({ ...run, shown: true })

export function nextPair(run: Run): Run {
  const last = run.at === run.pairs.length - 1
  return last ? { ...run, done: true, shown: true, lineup: null } : { ...run, at: run.at + 1, shown: false, lineup: null }
}

export type Outcome =
  /** The pick is practised against every lineup they could show. */
  | 'held'
  /** At least one lineup beats it. */
  | 'caught'
  /** Nothing is known to beat it, and something hasn't been recorded. */
  | 'unsure'
  /** Their pair left us nothing to finish with. */
  | 'stuck'

export interface PairReview {
  pair: Pair
  pick: Locked | null
  outcome: Outcome
  /** The lineup that beats the pick, or that nobody has an answer about. */
  against: TheirLineup | null
  /** The matchup behind the outcome. */
  matchup: Matchup | null
  /** Another last pick that covers every lineup of this pair. */
  better: ChampionId | null
  /** Matchups that would each, by themselves, give this pair a prepared answer. */
  repairs: Matchup[]
}

/** The first lineup that beats an answer, preferring a known failure over a missing fact. */
export function firstWeakness(answer: OurAnswer): number {
  const fails = answer.cells.findIndex((cell) => cell.status === 'unprepared')
  return fails >= 0 ? fails : answer.cells.findIndex((cell) => cell.status === 'unknown')
}

export function answerFor(result: PairResult, pick: Locked, lanes: readonly Role[]): OurAnswer | null {
  return result.answers.find((answer) => answer.fifth === pick.champion && lanes.every((role) => answer.lanes[role] === pick.assignment[role])) ?? null
}

/** What each pick came to, read from the plan as it is now. Pairs that were never reached are left out. */
export function review(plan: Plan, run: Run): PairReview[] {
  const problem = toProblem(plan)
  const engine = new Engine(problem)
  return run.pairs.flatMap((pair, index): PairReview[] => {
    const pick = run.picks[index] ?? null
    const reached = index < run.at || run.done || pick !== null
    if (!reached) return []
    const result = engine.analysePair(run.fourth, pair)
    const better = result.verdict === 'covered' ? result.witnessFifth : null
    const answer = pick && answerFor(result, pick, problem.lanes)
    if (!pick || !answer) {
      return [{ pair, pick, outcome: result.answers.length ? 'unsure' : 'stuck', against: null, matchup: null, better, repairs: [] }]
    }
    if (answer.overall === 'prepared') return [{ pair, pick, outcome: 'held', against: null, matchup: null, better: null, repairs: [] }]
    const weak = firstWeakness(answer)
    const cell = answer.cells[weak]!
    const repairs = better
      ? []
      : unready(result).filter((change) => new Engine(withPractice(problem, change)).analysePair(run.fourth, pair).verdict === 'covered')
    return [{
      pair, pick, better, repairs,
      outcome: cell.status === 'unprepared' ? 'caught' : 'unsure',
      against: result.lineups[weak]!,
      matchup: (cell.unprepared[0] ?? cell.unknown[0])!,
    }]
  })
}

/** Every matchup in this pair that isn't practised. */
function unready(result: PairResult): Matchup[] {
  const found = new Map<string, Matchup>()
  for (const answer of result.answers) for (const cell of answer.cells) for (const matchup of [...cell.unprepared, ...cell.unknown]) found.set(matchupKey(matchup), matchup)
  return [...found.values()]
}
