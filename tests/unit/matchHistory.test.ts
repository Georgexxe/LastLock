import { describe, expect, it } from 'vitest'
import { looksLikeMatchHistory, readMatchHistory } from '../../src/data/matchHistory'

/** Synthetic rows in the shape the starter repository's README describes. No real match data is used anywhere. */
const GAMES = 'title,series_id,game_id,game_number,map,patch,started_at,finished,winner_team_id,team1_id,team1_name,team1_side,team1_score,team2_id,team2_name,team2_side,team2_score,session,session_valid'
const ROSTERS = 'title,series_id,game_id,game_number,team_id,team_name,side,player_id,player_name,character_id,character_name,participation_status,session'

const game = (series: string, id: string, number: number, at: string, over: Partial<{ finished: string; valid: string; session: string; title: string }> = {}) =>
  [over.title ?? 'lol', series, id, number, 'rift', '26.1', at, over.finished ?? 'true', 'T1', 'T1', 'Alpha', 'blue', 1, 'T2', 'Beta', 'red', 0, over.session ?? '1', over.valid ?? 'true'].join(',')
const roster = (series: string, id: string, number: number, session = '1', change: (cells: string[], index: number) => string[] | null = (c) => c) =>
  Array.from({ length: 10 }, (_, i) => {
    const team = i < 5 ? ['T1', 'Alpha', 'blue'] : ['T2', 'Beta', 'red']
    return change(['lol', series, id, String(number), ...team, `P${i}`, `Player ${i}`, `C${i}`, `Champ ${i}`, 'played', session], i)
  }).filter((row) => row !== null).map((row) => row!.join(',')).join('\n')

const read = (games: string[], rosters: string[], options: Partial<Parameters<typeof readMatchHistory>[1]> = {}) =>
  readMatchHistory([[GAMES, ...games].join('\n'), [ROSTERS, ...rosters].join('\n')], { before: '2026-06-01', ...options })
const good = (result: ReturnType<typeof read>) => {
  if (!result.ok) throw new Error(result.message)
  return result.report
}

describe('match history, synthetic rows only', () => {
  it('counts games and series per player and champion', () => {
    const report = good(read(
      [game('S1', 'G1', 1, '2026-01-10T10:00:00Z'), game('S1', 'G2', 2, '2026-01-10T12:00:00Z'), game('S2', 'G1', 1, '2026-02-01T10:00:00Z')],
      [roster('S1', 'G1', 1), roster('S1', 'G2', 2), roster('S2', 'G1', 1)],
    ))
    expect(report.games).toHaveLength(3)
    expect(report.excluded).toEqual([])
    expect(report.appearances.find((a) => a.playerId === 'P0')).toMatchObject({ games: 3, series: 2, firstSeen: '2026-01-10T10:00:00Z', lastSeen: '2026-02-01T10:00:00Z', patches: ['26.1'] })
  })

  it('leaves out a second invalid session of the same game instead of merging it', () => {
    const report = good(read(
      [game('S1', 'G1', 1, '2026-01-10T10:00:00Z'), game('S1', 'G1', 1, '2026-01-14T10:00:00Z', { session: '2', valid: 'false' })],
      [roster('S1', 'G1', 1), roster('S1', 'G1', 1, '2', (c, i) => (i < 4 ? [...c.slice(0, 10), 'Other', ...c.slice(11)] : null))],
    ))
    expect(report.games).toHaveLength(1)
    expect(report.excluded).toEqual([{ reason: 'games from a session marked invalid', count: 1 }])
    expect(report.appearances.some((a) => a.champion.label === 'Other')).toBe(false)
  })

  it('leaves out unfinished, future, target, repeated and incomplete games, and says how many', () => {
    const report = good(read(
      [
        game('S1', 'G1', 1, '2026-01-10T10:00:00Z', { finished: 'false' }),
        game('S9', 'G1', 1, '2026-09-10T10:00:00Z'),
        game('S5', 'G1', 1, '2026-01-10T10:00:00Z'),
        game('S6', 'G1', 1, '2026-01-10T10:00:00Z'), game('S6', 'G1', 1, '2026-01-10T10:00:00Z'),
        game('S7', 'G1', 1, '2026-01-10T10:00:00Z'), game('S8', 'G1', 1, '2026-01-10T10:00:00Z'),
        game('S1', 'V1', 1, '2026-01-10T10:00:00Z', { title: 'val' }),
      ],
      [roster('S9', 'G1', 1), roster('S5', 'G1', 1), roster('S6', 'G1', 1), roster('S7', 'G1', 1, '1', (c, i) => (i === 3 ? null : c)), roster('S8', 'G1', 1, '1', (c, i) => (i === 1 ? [...c.slice(0, 7), 'P0', ...c.slice(8)] : c))],
      { exceptSeries: 'S5' },
    ))
    expect(report.games).toEqual([])
    expect(Object.fromEntries(report.excluded.map((e) => [e.reason, e.count]))).toEqual({
      'games that weren’t finished': 1, 'games on or after your date': 1, 'games from the series you’re preparing for': 1,
      'games listed twice': 2, 'games without two complete lineups': 2,
    })
  })

  it('rejects a roster row from a team that wasn’t in the game, or with the wrong game number', () => {
    for (const change of [(c: string[], i: number) => (i ? c : [...c.slice(0, 4), 'T9', ...c.slice(5)]), (c: string[], i: number) => (i ? c : [...c.slice(0, 3), '7', ...c.slice(4)])]) {
      expect(good(read([game('S1', 'G1', 1, '2026-01-10T10:00:00Z')], [roster('S1', 'G1', 1, '1', change)])).games).toEqual([])
    }
  })

  it('lists participation values it finds, and lets the coach decide which count', () => {
    const rows = [roster('S1', 'G1', 1), 'lol,S1,G1,1,T1,Alpha,blue,P10,Bench,C10,Champ 10,benched,1']
    const games = [game('S1', 'G1', 1, '2026-01-10T10:00:00Z')]
    expect(good(read(games, rows)).statuses).toEqual(['benched', 'played'])
    expect(good(read(games, rows)).games).toHaveLength(0)
    expect(good(read(games, rows, { played: ['played'] })).games).toHaveLength(1)
  })

  it('needs both files and says which columns are missing', () => {
    const one = readMatchHistory([GAMES], { before: '2026-06-01' })
    expect(one).toEqual({ ok: false, message: expect.stringMatching(/together/) })
    const short = readMatchHistory([GAMES.replace(',patch', ''), ROSTERS], { before: '2026-06-01' })
    expect(short).toEqual({ ok: false, message: expect.stringMatching(/missing columns.*patch/) })
  })

  it('recognises its own files and not a LastLock file', () => {
    expect(looksLikeMatchHistory([GAMES, ROSTERS])).toBe(true)
    expect(looksLikeMatchHistory(['team,player,role,champion'])).toBe(false)
  })
})
