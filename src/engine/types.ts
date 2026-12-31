import type { Assignment, ChampionId, Matchup, MatchupStatus, Role } from '../domain/types'

/** One team as the engine sees it: three locked champions, who may play what, and any fixed roles. */
export interface Side {
  locked: ChampionId[]
  pools: Record<Role, ChampionId[]>
  pins: Record<ChampionId, Role>
}

/**
 * Everything the engine needs. It holds no names, notes or fixtures.
 * A matchup missing from `matchups` is unknown.
 */
export interface Problem {
  /** Champions nobody has picked, banned or used up in an earlier game. */
  available: ChampionId[]
  us: Side
  them: Side
  lanes: Role[]
  matchups: Record<string, MatchupStatus>
}

export type LaneChampions = Partial<Record<Role, ChampionId>>

/** Every full assignment of their five champions that looks the same in the checked lanes. */
export interface TheirLineup {
  lanes: LaneChampions
  assignments: Assignment[]
}

export interface Cell {
  status: MatchupStatus
  unprepared: Matchup[]
  unknown: Matchup[]
}

/** One fifth pick with one fixed arrangement of our checked lanes. */
export interface OurAnswer {
  fifth: ChampionId
  lanes: LaneChampions
  assignments: Assignment[]
  /** One cell per entry of `PairResult.lineups`, in the same order. */
  cells: Cell[]
  /** `prepared` only when every cell is prepared. */
  overall: MatchupStatus
}

export type Verdict =
  /** One fixed answer is prepared against every lineup they can show. */
  | 'covered'
  /** Every lineup has a prepared answer, and no single answer can cover them all. */
  | 'split'
  /** At least one lineup has no answer at all. */
  | 'uncovered'
  /** No single answer can cover them all. Missing facts decide which of the two failures it is. */
  | 'fails-either-way'
  /** A shared answer may exist. It depends on matchups nobody has recorded. */
  | 'check'
  /** Their two picks removed every champion that could finish our draft. */
  | 'no-finish'
  /** Our draft could not be finished even before their reply. */
  | 'blocked-earlier'
  /** Their recorded pools cannot field this pair. */
  | 'no-lineup'
  /** No lanes were chosen, so only availability was tested. */
  | 'not-checked'

export interface PairSummary {
  pair: [ChampionId, ChampionId]
  verdict: Verdict
  /** Distinct champions that can still finish our draft. */
  finishes: ChampionId[]
  /** Champions that could have finished it before they took this pair. */
  taken: ChampionId[]
  lineupCount: number
  assignmentCount: number
  /** A complete lineup of ours. For a covered pair this is the shared answer. */
  witness: Assignment | null
  witnessFifth: ChampionId | null
  /** Matchups to ask about when the verdict is `check`. */
  missing: Matchup[]
}

export interface PairResult extends PairSummary {
  lineups: TheirLineup[]
  answers: OurAnswer[]
  /** Indexes into `answers` that hold against every lineup. */
  shared: number[]
  /** Indexes into `lineups` that have no possible answer. */
  exposed: number[]
}

export type Obstacle =
  /** These champions need more roles than they are allowed between them. */
  | { kind: 'crowded'; champions: ChampionId[]; roles: Role[] }
  /** The slot left open has no champion available in its pool. */
  | { kind: 'empty-slot'; roles: Role[] }

export interface FourthResult {
  fourth: ChampionId
  /** Possible fifth picks before they reply. */
  finishesBefore: ChampionId[]
  obstacle: Obstacle | null
  pairs: PairSummary[]
  covered: number
  /** Pairs that leave us with no legal fifth pick. */
  noFinish: number
  /** Pairs that leave exactly one fifth pick. */
  oneFinish: number
  /** True only for a nonempty set of pairs in which every pair is covered. */
  coversAll: boolean
  /** True when some pair certainly fails, whatever the missing facts turn out to be. */
  certainGap: boolean
}

export interface PracticeOption {
  change: Matchup
  fourth: ChampionId
  covered: number
  total: number
  coversAll: boolean
  /** Pairs that become covered by this one change. */
  repaired: [ChampionId, ChampionId][]
  /** Pairs still without a shared answer. */
  exposed: [ChampionId, ChampionId][]
  /** Pairs that still depend on something unrecorded. */
  unresolved: [ChampionId, ChampionId][]
}

export interface StressResult {
  pair: [ChampionId, ChampionId]
  finishes: { champion: ChampionId; assignment: Assignment }[]
  taken: ChampionId[]
  finishesBefore: ChampionId[]
  /** Whether their recorded pools can field the pair. Reported, never used to decide the result. */
  expected: boolean
}
