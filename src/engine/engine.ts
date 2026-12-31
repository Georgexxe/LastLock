import {
  matchupKey,
  type Assignment,
  type ChampionId,
  type Matchup,
  type MatchupStatus,
} from '../domain/types'
import { Roster } from './roster'
import type {
  Cell,
  FourthResult,
  LaneChampions,
  OurAnswer,
  PairResult,
  PairSummary,
  PracticeOption,
  Problem,
  StressResult,
  TheirLineup,
  Verdict,
} from './types'

type Pair = [ChampionId, ChampionId]

/** Verdicts that stay failures whatever the missing facts turn out to be. */
const FAILURES: ReadonlySet<Verdict> = new Set<Verdict>([
  'split',
  'uncovered',
  'fails-either-way',
  'no-finish',
  'blocked-earlier',
])

/**
 * The reasoning engine. It answers two separate questions about the last picks of a draft.
 *
 * 1. Availability: after our fourth pick and their last two, which champions can still legally finish our draft?
 * 2. Commitment: can one fifth pick, with our players already placed, be prepared against every lineup their two
 *    picks could turn into?
 *
 * Results depend only on the `Problem`. Nothing is read from the clock, the page or the example.
 */
export class Engine {
  private readonly ours: Roster
  private readonly theirs: Roster
  private readonly free: ChampionId[]
  private readonly finishes = new Map<ChampionId, ChampionId[]>()
  private readonly groups = new Map<string, TheirLineup[]>()
  private readonly answers = new Map<string, Omit<OurAnswer, 'cells' | 'overall'>[]>()
  private theirPairs: Pair[] | null = null

  constructor(private readonly problem: Problem) {
    this.ours = new Roster(problem.us)
    this.theirs = new Roster(problem.them)
    this.free = [...new Set(problem.available)]
  }

  /** Champions we could take fourth: free, and in at least one of our players' pools. */
  candidates(): ChampionId[] {
    return this.free.filter((champion) => this.ours.mask(champion) !== 0)
  }

  /** Champions that could complete our draft after `fourth`, before they reply. */
  finishesAfter(fourth: ChampionId): ChampionId[] {
    let found = this.finishes.get(fourth)
    if (!found) {
      found = this.free.includes(fourth)
        ? this.free.filter((fifth) => fifth !== fourth && this.ours.canField([fourth, fifth]))
        : []
      this.finishes.set(fourth, found)
    }
    return found
  }

  /** Every unordered pair their recorded pools can field once `fourth` is gone. */
  pairsAfter(fourth: ChampionId): Pair[] {
    this.theirPairs ??= this.listPairs()
    return this.theirPairs.filter((pair) => !pair.includes(fourth))
  }

  analysePair(fourth: ChampionId, pair: Pair): PairResult {
    const before = this.finishesAfter(fourth)
    const taken = before.filter((champion) => pair.includes(champion))
    const finishes = before.filter((champion) => !pair.includes(champion))
    const lineups = this.lineupGroups(pair)
    const answers = finishes.flatMap((fifth) =>
      this.answerGroups(fourth, fifth).map((group) => this.judge(group, lineups)),
    )
    const shared = indexesWhere(answers, (answer) => lineups.length > 0 && this.problem.lanes.length > 0 && answer.overall === 'prepared')
    const exposed = indexesWhere(lineups, (_, column) =>
      answers.every((answer) => answer.cells[column]!.status === 'unprepared'),
    )
    const verdict = this.verdict(before, finishes, lineups, answers, shared, exposed)
    const best = answers[shared[0] ?? 0]
    return {
      pair,
      verdict,
      finishes,
      taken,
      lineupCount: lineups.length,
      assignmentCount: lineups.reduce((sum, lineup) => sum + lineup.assignments.length, 0),
      witness: best?.assignments[0] ?? null,
      witnessFifth: best?.fifth ?? null,
      missing: verdict === 'check' ? missingFacts(answers) : [],
      lineups,
      answers,
      shared,
      exposed,
    }
  }

  analyseFourth(fourth: ChampionId): FourthResult {
    const finishesBefore = this.finishesAfter(fourth)
    const pairs = this.pairsAfter(fourth).map((pair) => summarise(this.analysePair(fourth, pair)))
    const covered = pairs.filter((pair) => pair.verdict === 'covered').length
    return {
      fourth,
      finishesBefore,
      obstacle: finishesBefore.length === 0 ? this.ours.obstacle(fourth) : null,
      pairs,
      covered,
      noFinish: pairs.filter((pair) => pair.finishes.length === 0).length,
      oneFinish: pairs.filter((pair) => pair.finishes.length === 1).length,
      coversAll: pairs.length > 0 && covered === pairs.length,
      certainGap: pairs.some((pair) => FAILURES.has(pair.verdict)),
    }
  }

  /**
   * Availability only, for any two champions the coach names. Their recorded pools are ignored, so this says nothing
   * about lanes or matchups.
   */
  stressPair(fourth: ChampionId, pair: Pair): StressResult {
    const finishesBefore = this.finishesAfter(fourth)
    return {
      pair,
      finishesBefore,
      taken: finishesBefore.filter((champion) => pair.includes(champion)),
      finishes: finishesBefore
        .filter((champion) => !pair.includes(champion))
        .map((champion) => ({ champion, assignment: this.ours.lineups([fourth, champion])[0]! })),
      expected: this.theirs.canField(pair),
    }
  }

  private listPairs(): Pair[] {
    const options = this.free.filter((champion) => this.theirs.mask(champion) !== 0)
    const pairs: Pair[] = []
    for (let i = 0; i < options.length; i++) {
      for (let j = i + 1; j < options.length; j++) {
        const pair: Pair = [options[i]!, options[j]!]
        if (this.theirs.canField(pair)) pairs.push(pair)
      }
    }
    return pairs
  }

  /** Their possible lineups, merged when they look the same in the checked lanes. No assignment is discarded. */
  private lineupGroups(pair: Pair): TheirLineup[] {
    const key = pair.join('>')
    let groups = this.groups.get(key)
    if (!groups) {
      groups = [...this.project(this.theirs.lineups(pair))].map(([, group]) => group)
      this.groups.set(key, groups)
    }
    return groups
  }

  private answerGroups(fourth: ChampionId, fifth: ChampionId): Omit<OurAnswer, 'cells' | 'overall'>[] {
    const key = `${fourth}>${fifth}`
    let groups = this.answers.get(key)
    if (!groups) {
      groups = [...this.project(this.ours.lineups([fourth, fifth]))].map(([, group]) => ({ fifth, ...group }))
      this.answers.set(key, groups)
    }
    return groups
  }

  private project(assignments: readonly Assignment[]): Map<string, TheirLineup> {
    const groups = new Map<string, TheirLineup>()
    for (const assignment of assignments) {
      const key = this.problem.lanes.map((role) => assignment[role]).join('|')
      const group = groups.get(key)
      if (group) group.assignments.push(assignment)
      else {
        const lanes: LaneChampions = {}
        for (const role of this.problem.lanes) lanes[role] = assignment[role]
        groups.set(key, { lanes, assignments: [assignment] })
      }
    }
    return groups
  }

  private judge(group: Omit<OurAnswer, 'cells' | 'overall'>, lineups: readonly TheirLineup[]): OurAnswer {
    const cells = lineups.map((lineup) => this.cell(group.lanes, lineup.lanes))
    return { ...group, cells, overall: worst(cells.map((cell) => cell.status)) }
  }

  private cell(ours: LaneChampions, theirs: LaneChampions): Cell {
    const unprepared: Matchup[] = []
    const unknown: Matchup[] = []
    for (const role of this.problem.lanes) {
      const matchup: Matchup = { role, ours: ours[role]!, theirs: theirs[role]! }
      const status = this.problem.matchups[matchupKey(matchup)] ?? 'unknown'
      if (status === 'unprepared') unprepared.push(matchup)
      else if (status === 'unknown') unknown.push(matchup)
    }
    return { status: unprepared.length ? 'unprepared' : unknown.length ? 'unknown' : 'prepared', unprepared, unknown }
  }

  private verdict(
    before: readonly ChampionId[],
    finishes: readonly ChampionId[],
    lineups: readonly TheirLineup[],
    answers: readonly OurAnswer[],
    shared: readonly number[],
    exposed: readonly number[],
  ): Verdict {
    if (before.length === 0) return 'blocked-earlier'
    if (lineups.length === 0) return 'no-lineup'
    if (finishes.length === 0) return 'no-finish'
    if (this.problem.lanes.length === 0) return 'not-checked'
    if (shared.length > 0) return 'covered'
    // Read every missing fact in our favour. If one answer could then cover everything, the facts decide.
    if (answers.some((answer) => answer.overall === 'unknown')) return 'check'
    if (exposed.length > 0) return 'uncovered'
    const eachAnswered = lineups.every((_, column) =>
      answers.some((answer) => answer.cells[column]!.status === 'prepared'),
    )
    return eachAnswered ? 'split' : 'fails-either-way'
  }
}

/** Repeats the analysis with exactly one shortlisted matchup treated as practised. The problem itself is not changed. */
export function withPractice(problem: Problem, change: Matchup): Problem {
  return { ...problem, matchups: { ...problem.matchups, [matchupKey(change)]: 'prepared' } }
}

export function explorePractice(problem: Problem, fourth: ChampionId, change: Matchup): PracticeOption {
  const now = new Map(new Engine(problem).analyseFourth(fourth).pairs.map((pair) => [pair.pair.join('+'), pair]))
  const after = new Engine(withPractice(problem, change)).analyseFourth(fourth)
  const pairsWith = (test: (pair: PairSummary) => boolean) => after.pairs.filter(test).map((pair) => pair.pair)
  return {
    change,
    fourth,
    covered: after.covered,
    total: after.pairs.length,
    coversAll: after.coversAll,
    repaired: pairsWith((p) => p.verdict === 'covered' && now.get(p.pair.join('+'))?.verdict !== 'covered'),
    exposed: pairsWith((p) => FAILURES.has(p.verdict)),
    unresolved: pairsWith((p) => p.verdict === 'check'),
  }
}

function summarise(result: PairResult): PairSummary {
  const { lineups: _lineups, answers: _answers, shared: _shared, exposed: _exposed, ...summary } = result
  return summary
}

/** An answer fails if any lineup fails, and is unresolved if none fails but a fact is missing. */
function worst(statuses: readonly MatchupStatus[]): MatchupStatus {
  if (statuses.includes('unprepared')) return 'unprepared'
  return statuses.includes('unknown') ? 'unknown' : 'prepared'
}

/** The unrecorded matchups behind every answer that could still turn out to cover the pair. */
function missingFacts(answers: readonly OurAnswer[]): Matchup[] {
  const found = new Map<string, Matchup>()
  for (const answer of answers) {
    if (answer.overall !== 'unknown') continue
    for (const cell of answer.cells) for (const matchup of cell.unknown) found.set(matchupKey(matchup), matchup)
  }
  return [...found.values()]
}

function indexesWhere<T>(items: readonly T[], test: (item: T, index: number) => boolean): number[] {
  const out: number[] = []
  items.forEach((item, index) => test(item, index) && out.push(index))
  return out
}
