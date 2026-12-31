import { championId, cleanLabel } from '../domain/names'
import type { Champion, ChampionId } from '../domain/types'
import { CsvError, parseCsv, type CsvRow } from './csv'

/**
 * Reads the League rows of `meta/games.csv` and `meta/rosters.csv` from the official hackathon starter data, on this
 * device only. It counts who has been seen on which champion in finished, valid games. It can't tell which role a
 * player had, or the order of a draft, so the coach decides both.
 *
 * Column names follow the starter repository's README. The files themselves are licensed and are not part of this
 * project, so everything here is tested with synthetic rows.
 */
const GAME_COLUMNS = ['title', 'series_id', 'game_id', 'game_number', 'patch', 'started_at', 'finished', 'team1_id', 'team2_id', 'session', 'session_valid']
const ROSTER_COLUMNS = ['title', 'series_id', 'game_id', 'game_number', 'team_id', 'team_name', 'player_id', 'player_name', 'character_id', 'character_name', 'participation_status', 'session']

export interface HistoryGame {
  key: string
  seriesId: string
  number: string
  startedAt: string
  patch: string
}

export interface Appearance {
  playerId: string
  playerName: string
  teamId: string
  teamName: string
  champion: Champion
  games: number
  series: number
  firstSeen: string
  lastSeen: string
  patches: string[]
  /** Every game behind the count, newest first. */
  seen: Sighting[]
}

export interface Sighting {
  at: string
  seriesId: string
  number: string
  patch: string
  against: string
}

export interface Exclusion {
  reason: string
  count: number
}

export interface HistoryReport {
  games: HistoryGame[]
  appearances: Appearance[]
  excluded: Exclusion[]
  /** Every value found in `participation_status`, so the coach can say which ones mean the player took part. */
  statuses: string[]
}

export type HistoryResult = { ok: true; report: HistoryReport } | { ok: false; message: string }

export interface HistoryOptions {
  /** Only games that started before this moment count. */
  before: string
  /** A series to leave out completely, usually the one being prepared for. */
  exceptSeries?: string
  /** Participation values that mean the player took part. Omit to include every status. An empty selection includes none. */
  played?: readonly string[]
  excludedStatuses?: readonly string[]
}

const header = (rows: readonly CsvRow[]): string[] => (rows[0]?.cells ?? []).map((cell) => cell.trim().toLowerCase())
const firstLine = (text: string): string[] => {
  const line = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? ''
  return line.split(',').map((cell) => cell.replace(/"/g, '').trim().toLowerCase())
}
const has = (columns: readonly string[], wanted: readonly string[]) => wanted.every((name) => columns.includes(name))

export function looksLikeMatchHistory(texts: readonly string[]): boolean {
  return texts.some((text) => {
    const columns = firstLine(text)
    return has(columns, ['series_id', 'game_id', 'session'])
  })
}

export function readMatchHistory(texts: readonly string[], options: HistoryOptions): HistoryResult {
  const tables: { columns: string[]; rows: CsvRow[] }[] = []
  try {
    for (const text of texts) {
      const rows = parseCsv(text)
      tables.push({ columns: header(rows), rows: rows.slice(1) })
    }
  } catch (error) {
    if (error instanceof CsvError) return { ok: false, message: error.message }
    throw error
  }
  const gamesTable = tables.find((table) => table.columns.includes('session_valid'))
  const rosterTable = tables.find((table) => table.columns.includes('participation_status'))
  if (!gamesTable || !rosterTable) return { ok: false, message: 'Choose games.csv and rosters.csv together. One lists the games, the other lists who played.' }
  const missing = [...GAME_COLUMNS.filter((c) => !gamesTable.columns.includes(c)), ...ROSTER_COLUMNS.filter((c) => !rosterTable.columns.includes(c))]
  if (missing.length) return { ok: false, message: `These files are missing columns LastLock needs: ${missing.join(', ')}.` }
  const cutoff = Date.parse(options.before)
  if (Number.isNaN(cutoff)) return { ok: false, message: 'Choose the date to look back from.' }

  const excluded = new Map<string, number>()
  const exclude = (reason: string, count = 1) => excluded.set(reason, (excluded.get(reason) ?? 0) + count)
  const cell = (table: { columns: string[] }, row: CsvRow, name: string) => (row.cells[table.columns.indexOf(name)] ?? '').trim()

  const games = new Map<string, HistoryGame & { teams: string[] }>()
  const doubled = new Set<string>()
  for (const row of gamesTable.rows) {
    const get = (name: string) => cell(gamesTable, row, name)
    if (get('title').toLowerCase() !== 'lol') continue
    // A restarted feed reuses series ids, so the session is part of what makes a game unique.
    const key = [get('series_id'), get('game_id'), get('session')].join('/')
    const started = Date.parse(get('started_at'))
    if (!get('series_id') || !get('game_id') || !get('session')) exclude('games without a complete id')
    else if (!isTrue(get('session_valid'))) exclude('games from a session marked invalid')
    else if (!isTrue(get('finished'))) exclude('games that weren’t finished')
    else if (Number.isNaN(started)) exclude('games without a start time')
    else if (get('series_id') === options.exceptSeries) exclude('games from the series you’re preparing for')
    else if (started >= cutoff) exclude('games on or after your date')
    else if (games.has(key) || doubled.has(key)) {
      if (games.delete(key)) exclude('games listed twice', 2)
      else exclude('games listed twice')
      doubled.add(key)
    } else {
      games.set(key, { key, seriesId: get('series_id'), number: get('game_number'), startedAt: get('started_at'), patch: get('patch'), teams: [get('team1_id'), get('team2_id')] })
    }
  }

  const statuses = new Set<string>()
  const rosters = new Map<string, { team: string; teamName: string; player: string; playerName: string; champion: Champion }[]>()
  const broken = new Set<string>()
  for (const row of rosterTable.rows) {
    const get = (name: string) => cell(rosterTable, row, name)
    if (get('title').toLowerCase() !== 'lol') continue
    const status = get('participation_status')
    statuses.add(status)
    const key = [get('series_id'), get('game_id'), get('session')].join('/')
    const game = games.get(key)
    if (!game) continue
    if (options.excludedStatuses?.includes(status) || (options.played !== undefined && !options.played.includes(status))) {
      exclude('players who didn’t take part')
      continue
    }
    const label = cleanLabel(get('character_name'))
    if (!get('player_id') || !label || !game.teams.includes(get('team_id')) || get('game_number') !== game.number) {
      broken.add(key)
      continue
    }
    const list = rosters.get(key) ?? []
    list.push({ team: get('team_id'), teamName: get('team_name'), player: get('player_id'), playerName: get('player_name'), champion: { id: championId(label), label } })
    rosters.set(key, list)
  }

  const seen = new Map<string, Appearance & { gameKeys: Set<string>; seriesIds: Set<string> }>()
  const kept: HistoryGame[] = []
  for (const [key, game] of games) {
    const list = rosters.get(key) ?? []
    const complete =
      !broken.has(key) &&
      list.length === 10 &&
      new Set(list.map((entry) => entry.player)).size === 10 &&
      new Set(list.map((entry) => entry.champion.id)).size === 10 &&
      game.teams.every((team) => list.filter((entry) => entry.team === team).length === 5)
    if (!complete) {
      exclude('games without two complete lineups')
      continue
    }
    kept.push({ key, seriesId: game.seriesId, number: game.number, startedAt: game.startedAt, patch: game.patch })
    for (const entry of list) {
      const id = `${entry.player}|${entry.champion.id}`
      const found = seen.get(id) ?? {
        playerId: entry.player, playerName: entry.playerName, teamId: entry.team, teamName: entry.teamName, champion: entry.champion,
        games: 0, series: 0, firstSeen: game.startedAt, lastSeen: game.startedAt, patches: [], seen: [], gameKeys: new Set<string>(), seriesIds: new Set<string>(),
      }
      found.gameKeys.add(key)
      found.seriesIds.add(game.seriesId)
      if (Date.parse(game.startedAt) < Date.parse(found.firstSeen)) found.firstSeen = game.startedAt
      if (Date.parse(game.startedAt) >= Date.parse(found.lastSeen)) {
        found.lastSeen = game.startedAt
        found.playerName = entry.playerName
        found.teamId = entry.team
        found.teamName = entry.teamName
      }
      found.seen.push({ at: game.startedAt, seriesId: game.seriesId, number: game.number, patch: game.patch, against: list.find((other) => other.team !== entry.team)?.teamName ?? '' })
      if (game.patch && !found.patches.includes(game.patch)) found.patches.push(game.patch)
      seen.set(id, found)
    }
  }
  return {
    ok: true,
    report: {
      games: kept,
      statuses: [...statuses].sort(),
      excluded: [...excluded].map(([reason, count]) => ({ reason, count })),
      appearances: [...seen.values()]
        .map(({ gameKeys, seriesIds, ...rest }) => ({ ...rest, seen: rest.seen.sort((a, b) => b.at.localeCompare(a.at)), games: gameKeys.size, series: seriesIds.size }))
        .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.playerName.localeCompare(b.playerName) || b.games - a.games),
    },
  }
}

/** A champion that more than one player on a team has used. It is a lane swap to prepare for. */
export interface SharedChampion {
  champion: Champion
  players: Appearance[]
  games: number
  lastSeen: string
}

/** Champions used by two or more players of one team, most recent first. */
export function sharedChampions(report: HistoryReport, teamId: string): SharedChampion[] {
  const byChampion = new Map<ChampionId, Appearance[]>()
  for (const entry of report.appearances) {
    if (entry.teamId === teamId) byChampion.set(entry.champion.id, [...(byChampion.get(entry.champion.id) ?? []), entry])
  }
  return [...byChampion.values()]
    .filter((players) => players.length > 1)
    .map((players) => ({
      champion: players[0]!.champion,
      players: [...players].sort((a, b) => b.games - a.games || a.playerName.localeCompare(b.playerName)),
      games: players.reduce((sum, entry) => sum + entry.games, 0),
      lastSeen: players.map((entry) => entry.lastSeen).sort().at(-1)!,
    }))
    .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen) || b.games - a.games || a.champion.label.localeCompare(b.champion.label))
}

const isTrue = (value: string): boolean => /^(true|1|yes)$/i.test(value)
