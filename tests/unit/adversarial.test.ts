import { describe, expect, it } from 'vitest'
import { ROLES, type MatchupStatus, type Role } from '../../src/domain/types'
import { Engine } from '../../src/engine/engine'
import { Roster } from '../../src/engine/roster'
import type { Problem, Side } from '../../src/engine/types'
import { refFinishes, refLineups, refPairs, refVerdict } from '../reference/solver'
import { key, problem, random } from '../fixtures/problems'

const lineupKey = (l: Record<Role, string> | string[]) => (Array.isArray(l) ? l : ROLES.map((r) => l[r])).join('|')

describe('lineup search', () => {
  it('moves a flexible early pick to make room', () => {
    const side: Side = {
      locked: ['flex', 'bo', 'su'],
      pools: { top: ['flex', 't'], jungle: ['flex', 'j'], mid: ['m'], bot: ['bo'], support: ['su'] },
      pins: {},
    }
    expect(new Roster(side).lineups(['t', 'm'])).toEqual([{ top: 't', jungle: 'flex', mid: 'm', bot: 'bo', support: 'su' }])
    // Placing flex top first, as a greedy pass would, leaves no room for t.
    expect(new Roster({ ...side, pins: { flex: 'top' } }).lineups(['t', 'm'])).toEqual([])
  })

  it('rejects duplicates, unknown champions and pins outside the pool', () => {
    const side = problem({ us: { top: ['a', 'b'], mid: ['a', 'c'] }, them: {} }).us
    const roster = new Roster(side)
    expect(roster.lineups(['a', 'a'])).toEqual([])
    expect(roster.lineups(['a', 'nobody'])).toEqual([])
    expect(new Roster({ ...side, pins: { a: 'support' } }).lineups(['a', 'b'])).toEqual([])
    expect(new Roster({ ...side, pins: { a: 'mid' } }).lineups(['a', 'c'])).toEqual([])
  })

  it('reports the smallest group fighting over too few roles', () => {
    const side = problem({ us: { top: ['a', 'b'], mid: ['z'] }, them: {} }).us
    expect(new Roster(side).crowded([...side.locked, 'a', 'b'])).toEqual({ kind: 'crowded', champions: ['a', 'b'], roles: ['top'] })
  })

  it('two orientations of a pair are one pair with two assignments', () => {
    const input = problem({ us: { top: ['a'], mid: ['m'] }, them: { top: ['x', 'y'], mid: ['x', 'y'] } })
    const [pair, ...rest] = new Engine(input).analyseFourth('m').pairs
    expect(rest).toEqual([])
    expect(pair!.assignmentCount).toBe(2)
  })

  it('counts one fifth with several lineups once', () => {
    const input = problem({ us: { top: ['a', 'b'], mid: ['a', 'b'] }, them: { top: ['x'], mid: ['y'] }, lanes: [] })
    expect(new Engine(input).analysePair('a', ['x', 'y']).finishes).toEqual(['b'])
  })

  it('a champion both teams want can be taken by either, once', () => {
    const input = problem({ us: { top: ['shared', 'a'], mid: ['m'] }, them: { top: ['shared', 'x'], mid: ['y'] } })
    const e = new Engine(input)
    expect(e.pairsAfter('shared').flat()).not.toContain('shared')
    expect(e.analysePair('m', ['shared', 'y']).finishes).toEqual(['a'])
    expect(e.analysePair('m', ['shared', 'y']).taken).toEqual(['shared'])
  })
})

describe('any pair', () => {
  it('ignores their pools, keeps ours, and says the pair was unexpected', () => {
    const input = problem({ us: { top: ['a', 'b'], mid: ['m'] }, them: { top: ['x'], mid: ['y'] }, extra: ['wild'] })
    const result = new Engine(input).stressPair('m', ['a', 'wild'])
    expect(result.expected).toBe(false)
    expect(result.taken).toEqual(['a'])
    expect(result.finishes.map((f) => f.champion)).toEqual(['b'])
  })
})

/** Builds a small but awkward plan: flexible locked picks, shared champions, pins, several lanes, missing facts. */
function randomProblem(seed: number): Problem {
  const next = random(seed)
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!
  const names = Array.from({ length: 9 }, (_, i) => `c${i}`)
  const side = (prefix: string): Side => {
    const locked = [0, 1, 2].map((i) => `${prefix}${i}`)
    const pools = Object.fromEntries(ROLES.map((r) => [r, [] as string[]])) as Side['pools']
    const roles = [...ROLES].sort(() => next() - 0.5)
    locked.forEach((champion, i) => {
      pools[roles[i]!].push(champion)
      if (next() < 0.5) pools[pick(ROLES)].push(champion)
    })
    for (const role of roles.slice(3)) for (const name of names) if (next() < 0.45) pools[role].push(name)
    for (const name of names) if (next() < 0.12) pools[pick(ROLES)].push(name)
    for (const role of ROLES) pools[role] = [...new Set(pools[role])]
    return { locked, pools, pins: next() < 0.25 ? { [locked[0]!]: pick(ROLES) } : {} }
  }
  const us = side('u')
  const them = side('t')
  const lanes = ROLES.filter(() => next() < 0.4)
  if (!lanes.length) lanes.push(pick(ROLES))
  const matchups: Problem['matchups'] = {}
  for (const lane of lanes) for (const a of us.pools[lane]) for (const b of them.pools[lane]) {
    const roll = next()
    const status: MatchupStatus | null = roll < 0.6 ? 'prepared' : roll < 0.94 ? 'unprepared' : null
    if (status) matchups[`${lane}|${a}|${b}`] = status
  }
  return { available: names, us, them, lanes, matchups }
}

const FIRST_SEED = 20261230
const RUNS = 400

describe('production engine against the slow reference', () => {
  it(`agrees on pairs, finishes, lineups and verdicts for ${RUNS} generated plans`, () => {
    let pairs = 0
    let flexible = 0
    const verdicts: Record<string, number> = {}
    for (let seed = FIRST_SEED; seed < FIRST_SEED + RUNS; seed++) {
      const input = randomProblem(seed)
      const e = new Engine(input)
      const where = `seed ${seed}`
      for (const fourth of input.available) {
        expect([...e.finishesAfter(fourth)].sort(), where).toEqual(refFinishes(input, fourth))
        expect(e.pairsAfter(fourth).map(key).sort(), where).toEqual(refPairs(input, fourth).map(key).sort())
        if (!e.candidates().includes(fourth)) continue
        for (const pair of e.pairsAfter(fourth)) {
          const found = e.analysePair(fourth, pair)
          pairs++
          expect([...found.finishes].sort(), where).toEqual(refFinishes(input, fourth, pair))
          const theirs = found.lineups.flatMap((l) => l.assignments.map(lineupKey)).sort()
          expect(theirs, where).toEqual(refLineups(input.them, pair).map(lineupKey).sort())
          if (theirs.length > 1) flexible++
          let expected: string
          try {
            expected = refVerdict(input, fourth, pair)
          } catch {
            continue
          }
          expect(found.verdict, `${where} ${fourth} ${pair.join('+')}`).toBe(expected)
          verdicts[found.verdict] = (verdicts[found.verdict] ?? 0) + 1
          for (const index of found.shared) {
            const answer = found.answers[index]!
            for (const h of refLineups(input.them, pair)) for (const lane of input.lanes) {
              expect(input.matchups[`${lane}|${answer.assignments[0]![lane]}|${h[ROLES.indexOf(lane)]}`], where).toBe('prepared')
            }
          }
        }
      }
    }
    // The comparison is only worth something if it met every kind of outcome.
    expect(pairs).toBeGreaterThan(5000)
    expect(flexible).toBeGreaterThan(500)
    for (const v of ['covered', 'split', 'uncovered', 'check', 'fails-either-way', 'no-finish', 'blocked-earlier']) {
      expect(verdicts[v] ?? 0, v).toBeGreaterThan(0)
    }
  }, 240_000)

  it('a larger pool of ours never removes a finish or breaks a covered pair', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const input = randomProblem(seed)
      const wider = structuredClone(input)
      const next = random(seed + 9999)
      wider.us.pools[ROLES[Math.floor(next() * 5)]!].push(input.available[Math.floor(next() * input.available.length)]!)
      const before = new Engine(input)
      const after = new Engine(wider)
      for (const fourth of before.candidates()) for (const pair of before.pairsAfter(fourth)) {
        const a = before.analysePair(fourth, pair)
        const b = after.analysePair(fourth, pair)
        for (const champion of a.finishes) expect(b.finishes).toContain(champion)
        if (a.verdict === 'covered') expect(b.verdict).toBe('covered')
      }
    }
  })

  it('three or more possible finishes always survive a two-champion reply', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const e = new Engine(randomProblem(seed))
      for (const fourth of e.candidates()) {
        if (e.finishesAfter(fourth).length < 3) continue
        for (const pair of e.pairsAfter(fourth)) expect(e.analysePair(fourth, pair).finishes.length).toBeGreaterThan(0)
      }
    }
  })
})
