import { ALIASES } from '../domain/catalog'
import { championId, cleanLabel, joinWords, Names } from '../domain/names'
import { newPlayerId, playerName, ROLE_LABELS, teamName } from '../domain/plan'
import {
  matchupKey,
  recordKey,
  ROLES,
  TEAMS,
  type Champion,
  type ChampionId,
  type MatchupRecord,
  type MatchupStatus,
  type Plan,
  type Role,
  type TeamId,
} from '../domain/types'
import { CsvError, parseCsv, readCell, writeCsv, type CsvRow } from './csv'
import { LIMITS, parsePlan } from './parsePlan'

export interface FileProblem {
  /** "Line 4", or a path inside a plan file. */
  where: string
  field: string
  message: string
}

export interface Change {
  /** What the change is about, for example "Idris, mid". */
  subject: string
  before: string
  after: string
}

/** Everything the coach sees before anything is applied. `next` is null while there is a problem. */
export interface Preview {
  kind: 'plan' | 'pools' | 'matchups'
  next: Plan | null
  changes: Change[]
  problems: FileProblem[]
  notes: string[]
  /** Names that are not in the champion list. The coach can add them and look at the preview again. */
  unknownNames: string[]
}

const MAX_ROWS = 3000

export function previewFile(text: string, current: Plan | null, addNames = false): Preview {
  const trimmed = text.replace(/^\uFEFF/, '').trimStart()
  if (trimmed === '') return problem('plan', 'File', '', 'This file is empty.')
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return previewPlan(text)
  if (text.length > LIMITS.bytes) return problem('pools', 'File', '', 'This file is larger than 1 MB.')
  let rows: CsvRow[]
  try {
    rows = parseCsv(text)
  } catch (error) {
    if (error instanceof CsvError) return problem('pools', `Line ${error.line}`, '', error.message)
    throw error
  }
  const header = (rows[0]?.cells ?? []).map((cell) => cell.trim().toLowerCase())
  const isPools = POOL_HEADER.every((name) => header.includes(name))
  const isMatchups = MATCHUP_HEADER.slice(0, 4).every((name) => header.includes(name))
  if (!isPools && !isMatchups) {
    return problem('pools', 'Line 1', 'header', `This doesn’t look like a LastLock file. Player pools start with “${POOL_HEADER.join(',')}”. Matchups start with “${MATCHUP_HEADER.join(',')}”.`)
  }
  if (!current) {
    return problem(isPools ? 'pools' : 'matchups', 'File', '', 'This file only updates an open plan. Start a new rehearsal or open a full plan first, then add it.')
  }
  if (rows.length > MAX_ROWS) return problem('pools', 'File', '', `This file has more than ${MAX_ROWS} rows.`)
  const table = new Table(header, rows.slice(1), current, addNames)
  return isPools ? previewPools(table) : previewMatchups(table)
}

export const POOL_HEADER = ['team', 'player', 'role', 'champion']
export const MATCHUP_HEADER = ['role', 'our_champion', 'their_champion', 'status', 'note']

const problem = (kind: Preview['kind'], where: string, field: string, message: string): Preview => ({
  kind, next: null, changes: [], problems: [{ where, field, message }], notes: [], unknownNames: [],
})

function previewPlan(text: string): Preview {
  const result = parsePlan(text)
  if (!result.ok) {
    return {
      kind: 'plan', next: null, changes: [], notes: [], unknownNames: [],
      problems: result.problems.map(({ path, message }) => ({ where: path || 'File', field: '', message })),
    }
  }
  return { kind: 'plan', next: result.plan, changes: [], problems: [], notes: [], unknownNames: [] }
}

/** Reads rows by column name and resolves champion names against the plan's own list. */
class Table {
  readonly problems: FileProblem[] = []
  readonly notes: string[] = []
  readonly unknown = new Map<ChampionId, string>()
  readonly champions: Champion[]
  private readonly known: Map<ChampionId, ChampionId>

  constructor(
    private readonly header: string[],
    readonly rows: CsvRow[],
    readonly plan: Plan,
    private readonly addNames: boolean,
  ) {
    this.champions = plan.champions.map((champion) => ({ ...champion }))
    this.known = new Map()
    for (const { id, label } of this.champions) {
      this.known.set(championId(label), id)
      this.known.set(id, id)
    }
    if (new Set(header.filter(Boolean)).size !== header.filter(Boolean).length) {
      this.problems.push({ where: 'Line 1', field: 'header', message: 'Two columns have the same name.' })
    }
  }

  report(row: CsvRow, field: string, message: string): void {
    this.problems.push({ where: `Line ${row.line}`, field, message })
  }

  cell(row: CsvRow, column: string): string {
    return readCell(row.cells[this.header.indexOf(column)] ?? '').trim()
  }

  required(row: CsvRow, column: string): string {
    const value = this.cell(row, column)
    if (!value) this.report(row, column, `The ${column.replace(/_/g, ' ')} is missing.`)
    return value
  }

  role(row: CsvRow): Role | null {
    const value = this.required(row, 'role').toLowerCase()
    if (!value) return null
    const role = ROLES.find((candidate) => candidate === value)
    if (!role) this.report(row, 'role', `“${value.slice(0, 30)}” isn’t a role. Use top, jungle, mid, bot or support.`)
    return role ?? null
  }

  champion(row: CsvRow, column: string): ChampionId | null {
    const label = cleanLabel(this.required(row, column))
    if (!label) return null
    const id = championId(label)
    const match = this.known.get(id) ?? this.known.get(ALIASES[id] ?? '')
    if (match) return match
    if (!id) {
      this.report(row, column, `“${label}” isn’t a champion name.`)
      return null
    }
    if (this.addNames) {
      this.champions.push({ id, label })
      this.known.set(id, id)
      return id
    }
    this.unknown.set(id, label)
    this.report(row, column, `“${label}” isn’t in this plan’s champion list. Check the spelling, or add it to the list.`)
    return null
  }

  finish(kind: Preview['kind'], next: Plan, changes: Change[]): Preview {
    return {
      kind,
      next: this.problems.length ? null : { ...next, champions: this.champions },
      changes: this.problems.length ? [] : changes,
      problems: this.problems,
      notes: this.notes,
      unknownNames: [...this.unknown.values()],
    }
  }
}

function previewPools(table: Table): Preview {
  const slots = new Map<string, { team: TeamId; role: Role; player: string; pool: ChampionId[]; row: CsvRow }>()
  const roleOfPlayer = new Map<string, Role>()
  let repeated = 0
  for (const row of table.rows) {
    const teamCell = table.required(row, 'team').toLowerCase()
    const team = TEAMS.find((candidate) => candidate === teamCell)
    if (teamCell && !team) table.report(row, 'team', `“${teamCell.slice(0, 30)}” isn’t a team. Use us or them.`)
    const player = table.required(row, 'player').slice(0, 40)
    const role = table.role(row)
    const champion = table.champion(row, 'champion')
    if (!team || !role || !player) continue
    const playerKey = `${team}|${player.toLowerCase()}`
    const knownRole = roleOfPlayer.get(playerKey)
    if (knownRole && knownRole !== role) {
      table.report(row, 'role', `${player} is already listed as ${knownRole}. Each player has one role.`)
      continue
    }
    roleOfPlayer.set(playerKey, role)
    const key = `${team}|${role}`
    const slot = slots.get(key) ?? { team, role, player, pool: [], row }
    if (slot.player.toLowerCase() !== player.toLowerCase()) {
      table.report(row, 'player', `${slot.player} is already the ${role} player for ${team}. Each role has one player.`)
      continue
    }
    slots.set(key, slot)
    if (!champion) continue
    if (slot.pool.includes(champion)) repeated++
    else slot.pool.push(champion)
  }
  if (table.rows.length === 0) table.problems.push({ where: 'File', field: '', message: 'There are no rows under the header.' })
  if (repeated) table.notes.push(`${repeated} repeated ${repeated === 1 ? 'row was' : 'rows were'} counted once.`)

  const next = structuredClone(table.plan)
  const names = new Names(table.champions)
  const changes: Change[] = []
  for (const { team, role, player, pool } of slots.values()) {
    const slot = next.teams[team].players[role]
    const samePerson = slot.name === '' || slot.name.toLowerCase() === player.toLowerCase()
    const subject = `${player}, ${ROLE_LABELS[role].toLowerCase()} for ${teamName(table.plan, team)}`
    if (!samePerson) {
      changes.push({ subject, before: `${slot.name} in this role`, after: `${player} in this role` })
      if (team === 'us' && next.matchups.some((m) => m.role === role && m.playerId === slot.id)) {
        table.notes.push(`${slot.name}’s practised matchups stay with ${slot.name}. Confirm what ${player} has practised.`)
      }
      slot.id = newPlayerId(team, role)
      if (team === 'us') {
        next.shortlist = next.shortlist.filter((m) => m.role !== role)
        next.drills = next.drills.filter((m) => m.role !== role)
      }
    }
    const before = names.list(slot.pool) || 'Nothing listed'
    const after = names.list(pool)
    slot.name = player
    slot.pool = pool
    if (before !== after) changes.push({ subject, before, after })
  }
  const untouched = TEAMS.flatMap((team) =>
    ROLES.filter((role) => !slots.has(`${team}|${role}`) && next.teams[team].players[role].pool.length > 0)
      .map((role) => playerName(next, team, role)),
  )
  if (untouched.length && !table.problems.length) table.notes.push(`${joinWords(untouched)} ${untouched.length === 1 ? 'isn’t' : 'aren’t'} in this file, so nothing changes for them.`)
  if (next.kind === 'series' && (next.picks.us.length < 3 || next.picks.them.length < 3)) {
    table.notes.push('This file holds players and their champions only. The picks and bans for this game are still to be entered.')
  }
  return table.finish('pools', next, changes)
}

function previewMatchups(table: Table): Preview {
  const next = structuredClone(table.plan)
  const names = new Names(table.champions)
  const seen = new Map<string, { status: MatchupStatus; line: number }>()
  const changes: Change[] = []
  let repeated = 0
  const existing = new Map(next.matchups.map((record) => [recordKey(record), record]))
  for (const row of table.rows) {
    const role = table.role(row)
    const ours = table.champion(row, 'our_champion')
    const theirs = table.champion(row, 'their_champion')
    const statusCell = table.required(row, 'status').toLowerCase()
    const status = (['prepared', 'unprepared', 'unknown'] as const).find((candidate) => candidate === statusCell)
    if (statusCell && !status) table.report(row, 'status', `“${statusCell.slice(0, 30)}” isn’t a status. Use prepared, unprepared or unknown.`)
    if (!role || !ours || !theirs || !status) continue
    if (ours === theirs) {
      table.report(row, 'their_champion', `${names.of(ours)} can’t play against itself.`)
      continue
    }
    const key = matchupKey({ role, ours, theirs })
    const earlier = seen.get(key)
    if (earlier) {
      if (earlier.status === status) repeated++
      else table.report(row, 'status', `This matchup is ${earlier.status} on line ${earlier.line} and ${status} here. Keep one.`)
      continue
    }
    seen.set(key, { status, line: row.line })
    const player = next.teams.us.players[role]
    const label = new Names(table.champions)
    const record: MatchupRecord = { role, ours, theirs, playerId: player.id, status, note: table.cell(row, 'note').slice(0, LIMITS.note) }
    const id = recordKey(record)
    const before = existing.get(id)
    if (before?.status !== status || before.note !== record.note) {
      changes.push({
        subject: `${label.of(ours)} against ${label.of(theirs)}, ${ROLE_LABELS[role].toLowerCase()}`,
        before: before ? STATUS_WORDS[before.status] : 'Not recorded',
        after: before?.status === status ? `${STATUS_WORDS[status]}, new note` : STATUS_WORDS[status],
      })
    }
    existing.set(id, record)
  }
  if (table.rows.length === 0) table.problems.push({ where: 'File', field: '', message: 'There are no rows under the header.' })
  if (repeated) table.notes.push(`${repeated} repeated ${repeated === 1 ? 'row was' : 'rows were'} counted once.`)
  next.matchups = [...existing.values()]
  return table.finish('matchups', next, changes)
}

export const STATUS_WORDS: Record<MatchupStatus, string> = {
  prepared: 'Practised',
  unprepared: 'Unprepared',
  unknown: 'Unknown',
}

export function poolsCsv(plan: Plan): string {
  const names = new Names(plan.champions)
  const rows = TEAMS.flatMap((team) =>
    ROLES.flatMap((role) =>
      plan.teams[team].players[role].pool.map((champion) => [team, playerName(plan, team, role), role, names.of(champion)]),
    ),
  )
  return writeCsv([POOL_HEADER, ...rows])
}

export function matchupsCsv(plan: Plan): string {
  const names = new Names(plan.champions)
  const rows = plan.matchups
    .filter((record) => plan.teams.us.players[record.role].id === record.playerId)
    .map((record) => [record.role, names.of(record.ours), names.of(record.theirs), record.status, record.note])
  return writeCsv([MATCHUP_HEADER, ...rows])
}

/** Splits pasted champion names on commas, semicolons, new lines or tabs, and matches each against the plan's list. */
export function readNames(text: string, champions: readonly Champion[]): { ids: ChampionId[]; unknown: string[] } {
  const known = new Map(champions.flatMap(({ id, label }) => [[championId(label), id], [id, id]] as const))
  const ids: ChampionId[] = []
  const unknown: string[] = []
  for (const part of text.split(/[,;\n\r\t|]+/)) {
    const label = cleanLabel(part)
    if (!label) continue
    const id = championId(label)
    const match = known.get(id) ?? known.get(ALIASES[id] ?? '')
    if (match) ids.push(match)
    else unknown.push(label)
  }
  return { ids, unknown }
}
