import {
  MATCHUP_STATUSES,
  ROLES,
  TEAMS,
  type Assignment,
  type Ban,
  type Champion,
  type ChampionId,
  type Drill,
  type Matchup,
  type MatchupRecord,
  type Plan,
  type Role,
  type Team,
  type TeamId,
} from '../domain/types'
import { cleanLabel } from '../domain/names'

export interface ParseProblem {
  /** Where in the file, for example `teams.us.players.mid.pool[2]`. */
  path: string
  message: string
}

export type ParseResult = { ok: true; plan: Plan } | { ok: false; problems: ParseProblem[] }

export const LIMITS = { bytes: 1_000_000, champions: 400, pool: 80, matchups: 3000, list: 200, note: 1000, title: 120 }
const ID = /^[\p{L}\p{N}-]{1,60}$/u

/**
 * Reads a plan from untrusted JSON. The result is a fresh object that contains only known fields, so nothing
 * unexpected in a file can reach the rest of the app. Every problem is reported, not just the first.
 */
export function parsePlan(text: string): ParseResult {
  if (text.length > LIMITS.bytes) return fail('', 'This file is larger than 1 MB. A plan is normally under 50 KB.')
  let raw: unknown
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    return fail('', `This isn’t readable as a plan file. ${describeJsonError(text, error)}`)
  }
  if (!isObject(raw)) return fail('', 'A plan file has to contain one plan.')
  if (raw.schemaVersion !== 2) {
    return fail('schemaVersion', raw.schemaVersion === undefined
      ? 'This file doesn’t say which plan version it is. Expected version 2.'
      : `This file is plan version ${String(raw.schemaVersion).slice(0, 20)}. This version of LastLock opens version 2.`)
  }
  const reader = new Reader()
  const plan = reader.plan(raw)
  return reader.problems.length ? { ok: false, problems: reader.problems } : { ok: true, plan }
}

const fail = (path: string, message: string): ParseResult => ({ ok: false, problems: [{ path, message }] })
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function describeJsonError(text: string, error: unknown): string {
  const position = /position (\d+)/.exec(error instanceof Error ? error.message : '')?.[1]
  if (!position) return text.trim() === '' ? 'It is empty.' : 'It may be cut off or edited by hand.'
  return `Something is wrong near line ${text.slice(0, Number(position)).split('\n').length}.`
}

class Reader {
  readonly problems: ParseProblem[] = []
  private known = new Set<ChampionId>()

  plan(raw: Record<string, unknown>): Plan {
    const champions = this.champions(raw.champions)
    this.known = new Set(champions.map((champion) => champion.id))
    const kind = this.oneOf(raw.kind, ['series', 'quick'] as const, 'kind')
    this.oneOf(raw.ruleset, ['hard-fearless'] as const, 'ruleset')
    const plan: Plan = {
      schemaVersion: 2,
      title: this.text(raw.title, 'title', LIMITS.title),
      kind,
      ruleset: 'hard-fearless',
      champions,
      bestOf: this.oneOf(raw.bestOf, [3, 5] as const, 'bestOf'),
      games: this.list(raw.games, 'games', 4).map((game, i) => this.game(game, `games[${i}]`)),
      firstPick: this.oneOf(raw.firstPick, TEAMS, 'firstPick'),
      ourSide: raw.ourSide == null ? null : this.oneOf(raw.ourSide, ['blue', 'red'] as const, 'ourSide'),
      bans: this.perTeam(raw.bans, 'bans', (value, path) => this.list(value, path, 5).map((ban, i) => this.ban(ban, `${path}[${i}]`))),
      picks: this.perTeam(raw.picks, 'picks', (value, path) => this.championList(value, path, 3)),
      teams: this.perTeam(raw.teams, 'teams', (value, path) => this.team(value, path)),
      openRoles: this.perTeam(raw.openRoles ?? { us: ['top', 'mid'], them: ['top', 'mid'] }, 'openRoles', (value, path) => this.roles(value, path)),
      lanesChecked: this.roles(raw.lanesChecked, 'lanesChecked'),
      matchups: this.list(raw.matchups, 'matchups', LIMITS.matchups).map((m, i) => this.record(m, `matchups[${i}]`)),
      shortlist: this.list(raw.shortlist ?? [], 'shortlist', LIMITS.list).map((m, i) => this.matchup(m, `shortlist[${i}]`)),
      drills: this.list(raw.drills ?? [], 'drills', LIMITS.list).map((m, i): Drill => ({
        ...this.matchup(m, `drills[${i}]`),
        note: this.text((isObject(m) && m.note) || '', `drills[${i}].note`, LIMITS.note),
      })),
      line: this.line(raw.line ?? {}),
      coachNote: this.text(raw.coachNote ?? '', 'coachNote', LIMITS.note),
      source: this.source(raw.source),
    }
    const playerIds = TEAMS.flatMap((team) => ROLES.map((role) => plan.teams[team].players[role].id))
    if (!this.problems.length && new Set(playerIds).size !== playerIds.length) this.report('teams', 'Two players share the same id.')
    return plan
  }

  private report(path: string, message: string): void {
    if (this.problems.length < 40) this.problems.push({ path, message })
  }

  private text(value: unknown, path: string, max: number): string {
    if (typeof value !== 'string') {
      this.report(path, 'Expected text here.')
      return ''
    }
    if (value.length > max) this.report(path, `This is longer than ${max} characters.`)
    return value.replace(/[^\P{C}\n]/gu, '').trim()
  }

  private oneOf<const T extends readonly (string | number)[]>(value: unknown, options: T, path: string): T[number] {
    if (options.includes(value as T[number])) return value as T[number]
    this.report(path, `Expected ${options.map((o) => `“${o}”`).join(' or ')}.`)
    return options[0]!
  }

  private list(value: unknown, path: string, max: number): unknown[] {
    if (!Array.isArray(value)) {
      this.report(path, 'Expected a list here.')
      return []
    }
    if (value.length > max) {
      this.report(path, `This list has ${value.length} entries. The most it can hold is ${max}.`)
      return value.slice(0, max)
    }
    return value
  }

  private champions(value: unknown): Champion[] {
    const seen = new Map<string, string>()
    return this.list(value, 'champions', LIMITS.champions).flatMap((entry, i) => {
      const path = `champions[${i}]`
      if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.label !== 'string') {
        this.report(path, 'Each champion needs an id and a label.')
        return []
      }
      const label = cleanLabel(entry.label)
      if (!ID.test(entry.id) || !label) {
        this.report(path, 'A champion id uses letters, numbers and hyphens, and the label can’t be empty.')
        return []
      }
      if (seen.has(entry.id)) {
        this.report(path, `“${label}” and “${seen.get(entry.id)}” have the same id.`)
        return []
      }
      seen.set(entry.id, label)
      return [{ id: entry.id, label }]
    })
  }

  private champion(value: unknown, path: string): ChampionId {
    if (typeof value === 'string' && this.known.has(value)) return value
    this.report(path, `${typeof value === 'string' ? `“${value.slice(0, 40)}”` : 'This entry'} is not in the plan’s champion list.`)
    return ''
  }

  private championList(value: unknown, path: string, max: number): ChampionId[] {
    return this.list(value, path, max).map((entry, i) => this.champion(entry, `${path}[${i}]`))
  }

  private ban(value: unknown, path: string): Ban {
    return value === null ? null : this.champion(value, path)
  }

  private role(value: unknown, path: string): Role {
    if (ROLES.includes(value as Role)) return value as Role
    this.report(path, 'Expected top, jungle, mid, bot or support.')
    return 'top'
  }

  private roles(value: unknown, path: string): Role[] {
    const roles = this.list(value, path, 5).map((role, i) => this.role(role, `${path}[${i}]`))
    if (new Set(roles).size !== roles.length) this.report(path, 'A role is listed twice.')
    return roles
  }

  private perTeam<T>(value: unknown, path: string, read: (value: unknown, path: string) => T): Record<TeamId, T> {
    const both = isObject(value) ? value : {}
    if (!isObject(value)) this.report(path, 'Expected one entry for “us” and one for “them”.')
    return { us: read(both.us, `${path}.us`), them: read(both.them, `${path}.them`) }
  }

  private game(value: unknown, path: string): Plan['games'][number] {
    const game = isObject(value) ? value : {}
    return {
      winner: this.oneOf(game.winner, TEAMS, `${path}.winner`),
      picks: this.perTeam(game.picks, `${path}.picks`, (picks, at) => this.championList(picks, at, 5)),
    }
  }

  private team(value: unknown, path: string): Team {
    const team = isObject(value) ? value : {}
    const rawPlayers = isObject(team.players) ? team.players : {}
    const players = {} as Team['players']
    for (const role of ROLES) {
      const at = `${path}.players.${role}`
      const player = rawPlayers[role]
      if (!isObject(player)) {
        this.report(at, 'This player slot is missing.')
        players[role] = { id: '', name: '', pool: [] }
        continue
      }
      const id = typeof player.id === 'string' && ID.test(player.id) ? player.id : ''
      if (!id) this.report(`${at}.id`, 'A player needs an id made of letters, numbers and hyphens.')
      const pool = this.championList(player.pool, `${at}.pool`, LIMITS.pool)
      if (new Set(pool).size !== pool.length) this.report(`${at}.pool`, 'A champion is listed twice.')
      players[role] = { id, name: this.text(player.name ?? '', `${at}.name`, 40), pool }
    }
    const pins: Team['pins'] = {}
    if (team.pins !== undefined && !isObject(team.pins)) this.report(`${path}.pins`, 'Expected champion ids and roles here.')
    for (const [champion, role] of Object.entries(isObject(team.pins) ? team.pins : {})) {
      const known = this.champion(champion, `${path}.pins`)
      if (known) pins[known] = this.role(role, `${path}.pins.${champion}`)
    }
    return { name: this.text(team.name ?? '', `${path}.name`, 40), players, pins }
  }

  private matchup(value: unknown, path: string): Matchup {
    const entry = isObject(value) ? value : {}
    return {
      role: this.role(entry.role, `${path}.role`),
      ours: this.champion(entry.ours, `${path}.ours`),
      theirs: this.champion(entry.theirs, `${path}.theirs`),
    }
  }

  private record(value: unknown, path: string): MatchupRecord {
    const entry = isObject(value) ? value : {}
    return {
      ...this.matchup(value, path),
      playerId: typeof entry.playerId === 'string' && ID.test(entry.playerId) ? entry.playerId : (this.report(`${path}.playerId`, 'This matchup doesn’t say which player it belongs to.'), ''),
      status: this.oneOf(entry.status, MATCHUP_STATUSES, `${path}.status`),
      note: this.text(entry.note ?? '', `${path}.note`, LIMITS.note),
    }
  }

  private line(value: unknown): Plan['line'] {
    const line = isObject(value) ? value : {}
    const fourth = line.fourth == null ? null : this.champion(line.fourth, 'line.fourth')
    let reply: Plan['line']['reply'] = null
    if (line.reply != null) {
      const pair = this.championList(line.reply, 'line.reply', 2)
      if (pair.length === 2 && pair[0] !== pair[1]) reply = [pair[0]!, pair[1]!]
      else this.report('line.reply', 'Their last two picks need two different champions.')
    }
    let fifth: Plan['line']['fifth'] = null
    if (line.fifth != null) {
      const raw = isObject(line.fifth) ? line.fifth : {}
      const lineup = isObject(raw.assignment) ? raw.assignment : {}
      const assignment = {} as Assignment
      for (const role of ROLES) {
        const champion = lineup[role]
        const anonymous = champion === `locked:us:${role}`
        assignment[role] = anonymous ? (champion as string) : this.champion(champion, `line.fifth.assignment.${role}`)
      }
      fifth = { champion: this.champion(raw.champion, 'line.fifth.champion'), assignment }
    }
    return { fourth, reply, fifth }
  }

  private source(value: unknown): Plan['source'] {
    const source = isObject(value) ? value : {}
    // Licensed match data is never written to a file, so a file that claims it is treated as edited by hand.
    const kind = source.kind === 'example' ? 'example' : 'manual'
    return { kind, label: this.text(source.label ?? '', 'source.label', 200) }
  }
}

export function writePlan(plan: Plan): string {
  if (plan.source.kind === 'licensed-local') throw new Error('Plans that use licensed match data stay on this device.')
  return `${JSON.stringify(plan, null, 2)}\n`
}
