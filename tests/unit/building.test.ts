import { describe, expect, it } from 'vitest'
import { boardFrom, dayWords, openRoles, type ScoutedPlayer } from '../../src/app/scout'
import { laneMatchups, likelyLane, nextStep, spotFor } from '../../src/app/steps'
import { readMatchHistory, sharedChampions } from '../../src/data/matchHistory'
import { parsePlan, writePlan } from '../../src/data/parsePlan'
import { emptyPlan } from '../../src/domain/plan'
import type { Plan, Role } from '../../src/domain/types'
import { validatePlan } from '../../src/domain/validate'
import { game5 } from '../../src/example/game5'
import { scoutingFiles } from '../../src/example/scouting'

const step = (plan: Plan) => nextStep(plan, validatePlan(plan))
const champion = (id: string) => ({ id, label: id, aliases: [] }) as unknown as ScoutedPlayer['champions'][number]
const player = (name: string, role: Role, ...champions: string[]): ScoutedPlayer => ({ name, role, champions: champions.map(champion) })

describe('the next question on the board', () => {
  it('walks through an empty plan one place at a time, until it is ready', () => {
    const plan = emptyPlan('quick')
    const asked: string[] = []
    const fill: Record<string, string[]> = { 'us.top': ['shen'], 'us.mid': ['vex'], 'them.top': ['yasuo', 'irelia'], 'them.mid': ['yasuo', 'irelia'] }
    for (let turn = 0; turn < 12; turn += 1) {
      const next = step(plan)
      asked.push(next.question)
      if (!next.spot) break
      if (next.spot.on === 'slot') plan.teams[next.spot.team].players[next.spot.role].pool = fill[`${next.spot.team}.${next.spot.role}`]!
      else if (next.check) plan.lanesChecked = [next.check]
      else if (next.spot.on === 'lane') plan.matchups = [{ role: 'top', playerId: plan.teams.us.players.top.id, ours: 'shen', theirs: 'yasuo', status: 'prepared' }] as Plan['matchups']
    }
    expect(asked).toEqual([
      'What has our top player prepared?', 'What has our mid player prepared?', 'What could their top player show?', 'What could their mid player show?',
      'Which lane could catch us out?', 'How ready are we in top lane?', 'The board is set. Ready to rehearse?',
    ])
  })

  it('puts something wrong ahead of something missing', () => {
    const plan = emptyPlan('quick')
    plan.openRoles.us = ['top']
    const next = step(plan)
    expect(next.spot).toEqual({ on: 'open' })
  })

  it('every message about a plan leads to a place that exists', () => {
    const plan = emptyPlan('series')
    for (const issue of validatePlan(plan)) expect(spotFor(issue, plan)).toHaveProperty('on')
  })

  it('has nothing left to ask about the example', () => {
    expect(step(game5()).spot).toBeNull()
  })

  it('suggests the lane where their players share a champion', () => {
    const plan = emptyPlan('quick')
    plan.openRoles = { us: ['jungle', 'mid'], them: ['jungle', 'mid'] }
    expect(likelyLane(plan)).toBe('jungle')
    plan.openRoles = { us: ['top', 'jungle', 'mid'], them: ['top', 'jungle', 'mid'] }
    plan.teams.them.players.mid.pool = ['zed']
    plan.teams.them.players.jungle.pool = ['zed']
    expect(likelyLane(plan)).toBe('jungle')
  })

  it('lists each possible matchup once and never a champion into itself', () => {
    const cells = laneMatchups(game5(), 'top')
    expect(cells.every((cell) => cell.ours !== cell.theirs)).toBe(true)
    expect(new Set(cells.map((cell) => `${cell.ours}|${cell.theirs}`)).size).toBe(cells.length)
    expect(cells.find((cell) => cell.ours === 'renekton' && cell.theirs === 'aurora')?.status).toBe('unprepared')
  })
})

describe('scouting', () => {
  const read = () => {
    const result = readMatchHistory(scoutingFiles().map((file) => file.text), { before: '2026-12-30' })
    if (!result.ok) throw new Error(result.message)
    return result.report
  }
  const quarryHill = () => read().appearances.find((entry) => entry.teamName === 'Quarry Hill')!.teamId

  it('finds the two champions that Quarry Hill moves around, with the games behind them', () => {
    const shared = sharedChampions(read(), quarryHill())
    expect(shared.map((entry) => entry.champion.label).sort()).toEqual(['Aurora', 'Gragas'])
    for (const entry of shared) {
      expect(entry.players.map((p) => p.playerName).sort()).toEqual(['Cato', 'Soren'])
      for (const p of entry.players) {
        expect(p.seen).toHaveLength(p.games)
        expect([...p.seen].sort((a, b) => b.at.localeCompare(a.at))).toEqual(p.seen)
        expect(p.lastSeen).toBe(p.seen[0]!.at)
        expect(p.seen.every((game) => game.against !== 'Quarry Hill')).toBe(true)
      }
    }
  })

  it('counts the restarted feed once', () => {
    const report = read()
    expect(report.games).toHaveLength(12)
    expect(report.excluded).toEqual([{ reason: 'games from a session marked invalid', count: 1 }])
  })

  it('opens the two roles that share the most champions', () => {
    expect(openRoles([player('A', 'support', 'x'), player('B', 'mid', 'x', 'y', 'z'), player('C', 'jungle', 'y', 'z')])).toEqual(['jungle', 'mid'])
    expect(openRoles([player('A', 'bot', 'x'), player('B', 'jungle', 'y')])).toEqual(['jungle', 'bot'])
    expect(openRoles([player('A', 'support', 'x')])).toEqual(['top', 'support'])
    for (const role of ['top', 'jungle', 'mid', 'bot', 'support'] as const) expect(openRoles([player('A', role, 'x')])).toHaveLength(2)
  })

  it('a made-up plan can be saved, and a licensed one can’t', () => {
    const players = [player('Cato', 'top', 'gragas'), player('Soren', 'mid', 'gragas')]
    const made = boardFrom('Quarry Hill', players, { into: null, kind: 'quick', madeUp: true })
    expect(made.source.kind).not.toBe('licensed-local')
    expect(made.title).toBe('Against Quarry Hill, from made-up matches')
    expect(parsePlan(writePlan(made)).ok).toBe(true)
    const real = boardFrom('Beta', players, { into: null, kind: 'quick', madeUp: false })
    expect(real.source.kind).toBe('licensed-local')
    expect(() => writePlan(real)).toThrow()
  })

  it('adds to an open plan without touching our side, and marks it licensed', () => {
    const into = game5()
    const plan = boardFrom('Quarry Hill', [player('Cato', 'top', 'sett')], { into, kind: 'quick', madeUp: false })
    expect(plan.teams.us).toEqual(into.teams.us)
    expect(plan.teams.them.players.top.pool).toEqual([...into.teams.them.players.top.pool, 'sett'])
    expect(plan.source.kind).toBe('licensed-local')
    expect(into).toEqual(game5())
  })

  it('a different player in a role starts with only the accepted champions', () => {
    const plan = boardFrom('Quarry Hill', [player('Someone', 'top', 'sett')], { into: game5(), kind: 'quick', madeUp: true })
    expect(plan.teams.them.players.top).toMatchObject({ name: 'Someone', pool: ['sett'] })
  })

  it('writes a date as it stands in the file', () => {
    expect(dayWords('2026-11-21T23:59:00Z')).toBe('21 Nov 2026')
    expect(dayWords('soon')).toBe('soon')
  })
})
