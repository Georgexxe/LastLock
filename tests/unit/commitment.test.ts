import { describe, expect, it } from 'vitest'
import type { MatchupStatus } from '../../src/domain/types'
import { Engine } from '../../src/engine/engine'
import type { Problem } from '../../src/engine/types'
import { refClassify, refVerdict } from '../reference/solver'
import { problem } from '../fixtures/problems'

const ACTIONS = ['a', 'b', 'c']
const HIDDEN = ['x', 'y']

/** Three tops for us against two champions that can each go top or mid: a free 3 × 2 practice sheet. */
const sheet = (cells: MatchupStatus[]): Problem =>
  problem({
    us: { top: ACTIONS, mid: ['m'] },
    them: { top: HIDDEN, mid: HIDDEN },
    matchups: Object.fromEntries(cells.map((s, i) => [`top|${ACTIONS[Math.floor(i / 2)]}|${HIDDEN[i % 2]}`, s])),
  })
const verdict = (cells: MatchupStatus[]) => new Engine(sheet(cells)).analysePair('m', ['x', 'y']).verdict

function* words<T>(alphabet: readonly T[], length: number): Generator<T[]> {
  for (let n = 0; n < alphabet.length ** length; n++) {
    yield Array.from({ length }, (_, i) => alphabet[Math.floor(n / alphabet.length ** i) % alphabet.length]!)
  }
}

describe('every 3 × 2 practice sheet', () => {
  it('64 known sheets: 37 shared, 12 split, 15 uncovered', () => {
    const counts: Record<string, number> = {}
    for (const cells of words(['prepared', 'unprepared'] as const, 6)) {
      const grid = ACTIONS.map((_, r) => HIDDEN.map((_, c) => cells[r * 2 + c] === 'prepared'))
      const found = verdict(cells)
      expect(found).toBe(refClassify(grid))
      counts[found] = (counts[found] ?? 0) + 1
    }
    expect(counts).toEqual({ covered: 37, split: 12, uncovered: 15 })
  })

  it('729 sheets with missing facts, each checked against every way of filling them in', () => {
    const counts: Record<string, number> = {}
    for (const cells of words(['prepared', 'unprepared', 'unknown'] as const, 6)) {
      const gaps = cells.flatMap((c, i) => (c === 'unknown' ? [i] : []))
      const outcomes = new Set<string>()
      for (let mask = 0; mask < 1 << gaps.length; mask++) {
        const full = cells.map((c, i) => (c === 'unknown' ? Boolean(mask & (1 << gaps.indexOf(i))) : c === 'prepared'))
        outcomes.add(refClassify(ACTIONS.map((_, r) => HIDDEN.map((_, c) => full[r * 2 + c]!))))
      }
      const expected = outcomes.size === 1 ? [...outcomes][0]! : outcomes.has('covered') ? 'check' : 'fails-either-way'
      const found = verdict(cells)
      expect(found, cells.join(',')).toBe(expected)
      counts[found] = (counts[found] ?? 0) + 1
    }
    expect(counts).toEqual({ covered: 217, split: 24, uncovered: 53, 'fails-either-way': 48, check: 387 })
  })
})

describe('one fixed answer, not one champion name', () => {
  it('does not accept a champion that needs two different arrangements of our team', () => {
    // f can go top with g mid, or mid with g top. Each arrangement holds against one of their lineups only.
    const input = problem({
      us: { top: ['f', 'g'], mid: ['f', 'g'] },
      them: { top: ['x', 'y'], mid: ['x', 'y'] },
      lanes: ['top', 'mid'],
      matchups: {
        'top|f|x': 'prepared', 'mid|g|y': 'prepared', // f top holds when x is top
        'top|g|y': 'prepared', 'mid|f|x': 'prepared', // f mid holds when y is top
        'top|f|y': 'unprepared', 'mid|g|x': 'unprepared', 'top|g|x': 'unprepared', 'mid|f|y': 'unprepared',
      },
    })
    const result = new Engine(input).analysePair('g', ['x', 'y'])
    const byName = result.lineups.map((_, i) => new Set(result.answers.filter((a) => a.cells[i]!.status === 'prepared').map((a) => a.fifth)))
    // Comparing names alone would report f as the shared answer.
    expect([...byName[0]!].filter((name) => byName[1]!.has(name))).toEqual(['f'])
    expect(result.verdict).toBe('split')
    expect(result.shared).toEqual([])
    expect(refVerdict(input, 'g', ['x', 'y'])).toBe('split')
  })

  it('needs all three lineups to prove a failure when every two of them overlap', () => {
    // Our a, b, c go top. Their locked z may move too, so x, y and z each reach top.
    const input = problem({
      us: { top: ['a', 'b', 'c'], mid: ['m'] },
      them: { top: ['x', 'y', 'z'], mid: ['x', 'y', 'z'], jungle: ['x', 'y', 'z'] },
      themLocked: ['z', 'their-bot', 'their-support'],
      matchups: {
        'top|a|x': 'prepared', 'top|b|x': 'prepared', 'top|c|x': 'unprepared',
        'top|a|y': 'unprepared', 'top|b|y': 'prepared', 'top|c|y': 'prepared',
        'top|a|z': 'prepared', 'top|b|z': 'unprepared', 'top|c|z': 'prepared',
      },
    })
    const result = new Engine(input).analysePair('m', ['x', 'y'])
    expect(result.lineups).toHaveLength(3)
    expect(result.assignmentCount).toBe(6)
    const accepted = result.lineups.map((_, i) => result.answers.filter((a) => a.cells[i]!.status === 'prepared').map((a) => a.fifth))
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) {
      expect(accepted[i]!.some((name) => accepted[j]!.includes(name))).toBe(true)
    }
    expect(result.verdict).toBe('split')
    expect(refVerdict(input, 'm', ['x', 'y'])).toBe('split')
  })

  it('a definite shared answer wins even when other options have missing facts', () => {
    expect(verdict(['prepared', 'prepared', 'unknown', 'unknown', 'unprepared', 'unknown'])).toBe('covered')
  })

  it('names the lineup with no possible answer', () => {
    const result = new Engine(sheet(['prepared', 'unprepared', 'prepared', 'unprepared', 'unknown', 'unprepared'])).analysePair('m', ['x', 'y'])
    expect(result.verdict).toBe('uncovered')
    expect(result.exposed.map((i) => result.lineups[i]!.lanes.top)).toEqual(['y'])
  })

  it('never reports success from nothing', () => {
    const noOpponents = problem({ us: { top: ['a'], mid: ['m'] }, them: { top: [], mid: [] } })
    const none = new Engine(noOpponents).analyseFourth('m')
    expect([none.pairs.length, none.coversAll, none.certainGap]).toEqual([0, false, false])
    expect(new Engine(noOpponents).analysePair('m', ['p', 'q']).verdict).toBe('no-lineup')
    const noLanes = { ...sheet(['prepared', 'prepared', 'prepared', 'prepared', 'prepared', 'prepared']), lanes: [] }
    expect(new Engine(noLanes).analysePair('m', ['x', 'y']).verdict).toBe('not-checked')
    expect(new Engine(noLanes).analyseFourth('m').coversAll).toBe(false)
  })

  it('blames the earlier constraint, not their reply, when we could not finish anyway', () => {
    const input = problem({ us: { top: ['a'], mid: ['a'] }, them: { top: ['x'], mid: ['y'] } })
    const result = new Engine(input).analyseFourth('a')
    expect(result.finishesBefore).toEqual([])
    expect(result.obstacle).toEqual({ kind: 'empty-slot', roles: ['top', 'mid'] })
    expect(result.pairs[0]!.verdict).toBe('blocked-earlier')
    expect(result.pairs[0]!.taken).toEqual([])
  })

  it('two lanes: several problems in one lineup still count as one lineup', () => {
    const input = problem({
      us: { top: ['a'], mid: ['m'] }, them: { top: ['x'], mid: ['y'] }, lanes: ['top', 'mid'],
      matchups: { 'top|a|x': 'unprepared', 'mid|m|y': 'unprepared' },
    })
    const result = new Engine(input).analysePair('m', ['x', 'y'])
    expect(result.lineupCount).toBe(1)
    expect(result.answers[0]!.cells[0]!.unprepared).toHaveLength(2)
    expect(result.verdict).toBe('uncovered')
  })
})
