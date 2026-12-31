export const ROLES = ['top', 'jungle', 'mid', 'bot', 'support'] as const
export type Role = (typeof ROLES)[number]
export const TEAMS = ['us', 'them'] as const
export type TeamId = (typeof TEAMS)[number]
export type ChampionId = string

export const MATCHUP_STATUSES = ['prepared', 'unprepared', 'unknown'] as const
export type MatchupStatus = (typeof MATCHUP_STATUSES)[number]

/** One champion for each of the five player slots. */
export type Assignment = Record<Role, ChampionId>

export interface Champion {
  id: ChampionId
  label: string
}

export interface Player {
  /** Stable identity. Practice records belong to a player, not to a role. */
  id: string
  name: string
  /** Champions this player is allowed to be given in the rehearsal. */
  pool: ChampionId[]
}

export interface Team {
  name: string
  players: Record<Role, Player>
  /** A champion the coach has fixed to one role. */
  pins: Record<ChampionId, Role>
}

export interface PreviousGame {
  winner: TeamId
  picks: Record<TeamId, ChampionId[]>
}

/** A ban slot. `null` is a ban the team skipped on purpose. */
export type Ban = ChampionId | null

export interface Matchup {
  role: Role
  ours: ChampionId
  theirs: ChampionId
}

export interface MatchupRecord extends Matchup {
  /** The player who did the practice. A record stops counting if the slot changes hands. */
  playerId: string
  status: MatchupStatus
  note: string
}

export interface Drill extends Matchup {
  note: string
}

export interface DraftLine {
  fourth: ChampionId | null
  reply: [ChampionId, ChampionId] | null
  fifth: { champion: ChampionId; assignment: Assignment } | null
}

export type SourceKind = 'manual' | 'example' | 'licensed-local'

export interface Plan {
  schemaVersion: 2
  title: string
  /** `series` checks the whole match. `quick` trusts the coach that earlier picks and bans are removed. */
  kind: 'series' | 'quick'
  ruleset: 'hard-fearless'
  champions: Champion[]
  bestOf: 3 | 5
  games: PreviousGame[]
  /** Team that opens the current draft. A rehearsal needs this to be `them`. */
  firstPick: TeamId
  /** Map side is recorded for the coach. It never changes a result. */
  ourSide: 'blue' | 'red' | null
  bans: Record<TeamId, Ban[]>
  picks: Record<TeamId, ChampionId[]>
  teams: Record<TeamId, Team>
  /** Quick rehearsals only: the two slots each team still has to fill. */
  openRoles: Record<TeamId, Role[]>
  lanesChecked: Role[]
  matchups: MatchupRecord[]
  shortlist: Matchup[]
  drills: Drill[]
  line: DraftLine
  coachNote: string
  source: { kind: SourceKind; label: string }
}

export const matchupKey = (m: Matchup): string => `${m.role}|${m.ours}|${m.theirs}`

/** Persisted practice belongs to a particular player, including across substitutions. */
export const recordKey = (record: Matchup & { playerId: string }): string =>
  JSON.stringify([record.playerId, matchupKey(record)])
export const pairKey = (pair: readonly [ChampionId, ChampionId]): string => [...pair].sort().join('+')
export const otherTeam = (team: TeamId): TeamId => (team === 'us' ? 'them' : 'us')
