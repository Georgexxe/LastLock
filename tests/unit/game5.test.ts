import { describe, expect, it } from 'vitest'
import { toProblem, availableChampions, usedEarlier } from '../../src/domain/problem'
import type { MatchupStatus, Plan } from '../../src/domain/types'
import { Engine, explorePractice, withPractice } from '../../src/engine/engine'
import { game5 } from '../../src/example/game5'
import { refPairs, refVerdict } from '../reference/solver'

const setStatus = (plan: Plan, ours: string, theirs: string, status: MatchupStatus | null): Plan => ({
  ...plan,
  matchups:
    status === null
      ? plan.matchups.filter((m) => !(m.ours === ours && m.theirs === theirs))
      : plan.matchups.map((m) => (m.ours === ours && m.theirs === theirs ? { ...m, status } : m)),
})
const without = (plan: Plan, team: 'us' | 'them', role: 'top' | 'mid', champion: string): Plan => {
  const copy = structuredClone(plan)
  copy.teams[team].players[role].pool = copy.teams[team].players[role].pool.filter((c) => c !== champion)
  return copy
}
const engine = (plan: Plan) => new Engine(toProblem(plan))
const failing = (e: Engine, fourth: string) =>
  e.analyseFourth(fourth).pairs.filter((p) => p.verdict !== 'covered').map((p) => [...p.pair].sort().join('+')).sort()
const DISPUTED: [string, string] = ['gragas', 'aurora']

describe('Game 5 example', () => {
  const plan = game5()

  it('is a legal 2–2 draft with 56 separate champions that miss the seven in play', () => {
    const gone = [...usedEarlier(plan).keys(), ...plan.bans.us, ...plan.bans.them, ...plan.picks.us, ...plan.picks.them]
    expect(usedEarlier(plan).size).toBe(40)
    expect(new Set(gone).size).toBe(56)
    for (const id of ['renekton', 'ornn', 'ksante', 'orianna', 'gragas', 'aurora', 'taliyah']) {
      expect(gone).not.toContain(id)
      expect(availableChampions(plan)).toContain(id)
    }
    expect(plan.champions.length).toBe(new Set(plan.champions.map((c) => c.id)).size)
  })

  it.each([
    ['orianna', 6, 5, ['aurora+gragas']],
    ['gragas', 3, 3, []],
    ['renekton', 3, 1, ['aurora+gragas', 'aurora+taliyah']],
    ['ornn', 6, 4, ['aurora+gragas', 'gragas+taliyah']],
    ['ksante', 6, 4, ['aurora+gragas', 'aurora+taliyah']],
  ])('%s fourth: %i pairs, %i covered', (fourth, total, covered, gaps) => {
    const result = engine(plan).analyseFourth(fourth)
    expect(result.pairs).toHaveLength(total)
    expect(result.covered).toBe(covered)
    expect(failing(engine(plan), fourth)).toEqual(gaps)
    const problem = toProblem(plan)
    expect(refPairs(problem, fourth)).toHaveLength(total)
    for (const pair of result.pairs) expect(refVerdict(problem, fourth, pair.pair)).toBe(pair.verdict)
  })

  it('finds the split: prepared for either lineup, no pick for both', () => {
    const result = engine(plan).analysePair('orianna', DISPUTED)
    expect(result.verdict).toBe('split')
    expect(result.lineups.map((l) => l.lanes.top)).toEqual(['gragas', 'aurora'])
    expect(result.finishes.sort()).toEqual(['ksante', 'ornn', 'renekton'])
    const accepted = result.lineups.map((_, i) =>
      result.answers.filter((a) => a.cells[i]!.status === 'prepared').map((a) => a.fifth).sort(),
    )
    expect(accepted).toEqual([['ksante', 'renekton'], ['ornn']])
    // A failing lineup exists for every answer.
    for (const answer of result.answers) expect(answer.cells.some((c) => c.status === 'unprepared')).toBe(true)
  })

  it('counts seven assignments across six pairs after Orianna', () => {
    const pairs = engine(plan).analyseFourth('orianna').pairs
    expect(pairs.reduce((sum, p) => sum + p.assignmentCount, 0)).toBe(7)
  })

  it('shrinks to five pairs, all covered, once they rule out Gragas mid', () => {
    const result = engine(without(plan, 'them', 'mid', 'gragas')).analyseFourth('orianna')
    expect([result.covered, result.pairs.length]).toEqual([5, 5])
  })

  it('reversal 1: Gragas fourth leaves three pairs and Ornn covers each one', () => {
    const e = engine(plan)
    const result = e.analyseFourth('gragas')
    expect(result.pairs.map((p) => [...p.pair].sort().join('+')).sort()).toEqual([
      'aurora+renekton', 'aurora+taliyah', 'renekton+taliyah',
    ])
    for (const { pair } of result.pairs) {
      const detail = e.analysePair('gragas', pair)
      expect(detail.shared.map((i) => detail.answers[i]!.assignments[0])).toContainEqual(
        expect.objectContaining({ top: 'ornn', mid: 'gragas' }),
      )
    }
  })

  it('reversal 2: without our Gragas mid, four fourths remain and all leave a gap', () => {
    const changed = engine(without(plan, 'us', 'mid', 'gragas'))
    expect(changed.candidates().sort()).toEqual(['ksante', 'orianna', 'ornn', 'renekton'])
    for (const fourth of changed.candidates()) {
      const result = changed.analyseFourth(fourth)
      expect(result.coversAll).toBe(false)
      expect(result.certainGap).toBe(true)
    }
    expect(changed.analysePair('orianna', DISPUTED).verdict).toBe('split')
    // Their Gragas is a separate control.
    expect(changed.pairsAfter('orianna')).toHaveLength(6)
  })

  it('reversal 3: three separate single changes each repair Orianna, and the original is untouched', () => {
    const problem = toProblem(without(plan, 'us', 'mid', 'gragas'))
    const before = JSON.stringify(problem)
    const changes = [
      { role: 'top', ours: 'ksante', theirs: 'aurora' },
      { role: 'top', ours: 'renekton', theirs: 'aurora' },
      { role: 'top', ours: 'ornn', theirs: 'gragas' },
    ] as const
    for (const change of changes) {
      const option = explorePractice(problem, 'orianna', change)
      expect([option.covered, option.total, option.coversAll]).toEqual([6, 6, true])
      expect(option.repaired.map((p) => [...p].sort().join('+'))).toEqual(['aurora+gragas'])
    }
    expect(explorePractice(problem, 'ksante', changes[0])).toMatchObject({ covered: 6, total: 6, coversAll: true })
    const preview = new Engine(withPractice(problem, changes[0])).analysePair('orianna', DISPUTED)
    expect(preview.shared.map((i) => preview.answers[i]!.fifth)).toEqual(['ksante'])
    expect(JSON.stringify(problem)).toBe(before)
    expect(new Engine(problem).analyseFourth('orianna').covered).toBe(5)
  })

  it.each([['unknown' as const], [null]])('reversal 4: K’Sante into Aurora %s asks for a check', (status) => {
    const result = engine(setStatus(plan, 'ksante', 'aurora', status)).analysePair('orianna', DISPUTED)
    expect(result.verdict).toBe('check')
    expect(result.missing).toEqual([{ role: 'top', ours: 'ksante', theirs: 'aurora' }])
  })

  it('reversal 4: prepared settles it', () => {
    expect(engine(setStatus(plan, 'ksante', 'aurora', 'prepared')).analysePair('orianna', DISPUTED).verdict).toBe('covered')
  })
})
