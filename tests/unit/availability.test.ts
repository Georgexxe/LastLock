import { describe, expect, it } from 'vitest'
import { Engine } from '../../src/engine/engine'
import { refFinishes, refPairs } from '../reference/solver'
import { key, problem } from '../fixtures/problems'

/** The secondary fixture. It tests availability only and shares nothing with the Game 5 example. */
const fixture = (gragasMid: boolean) =>
  problem({
    us: { top: ['gragas', 'renekton', 'ornn'], mid: gragasMid ? ['gragas', 'orianna'] : ['orianna'] },
    them: { top: ['gragas', 'ornn', 'ksante'], mid: ['orianna', 'renekton', 'taliyah'] },
    lanes: [],
  })

const EXPECTED: [boolean, string, Record<string, string[]>][] = [
  [true, 'renekton', {
    'gragas+orianna': [], 'gragas+taliyah': ['orianna'], 'orianna+ornn': ['gragas'],
    'ornn+taliyah': ['gragas', 'orianna'], 'ksante+orianna': ['gragas'], 'ksante+taliyah': ['gragas', 'orianna'],
  }],
  [true, 'gragas', {
    'orianna+ornn': ['renekton'], 'ornn+renekton': ['orianna'], 'ornn+taliyah': ['orianna', 'renekton'],
    'ksante+orianna': ['ornn', 'renekton'], 'ksante+renekton': ['orianna', 'ornn'], 'ksante+taliyah': ['orianna', 'ornn', 'renekton'],
  }],
  [true, 'orianna', {
    'gragas+renekton': ['ornn'], 'gragas+taliyah': ['ornn', 'renekton'], 'ornn+renekton': ['gragas'],
    'ornn+taliyah': ['gragas', 'renekton'], 'ksante+renekton': ['gragas', 'ornn'], 'ksante+taliyah': ['gragas', 'ornn', 'renekton'],
  }],
  [true, 'ornn', {
    'gragas+orianna': [], 'gragas+renekton': ['orianna'], 'gragas+taliyah': ['orianna'],
    'ksante+orianna': ['gragas'], 'ksante+renekton': ['gragas', 'orianna'], 'ksante+taliyah': ['gragas', 'orianna'],
  }],
  [false, 'renekton', {
    'gragas+orianna': [], 'gragas+taliyah': ['orianna'], 'orianna+ornn': [],
    'ornn+taliyah': ['orianna'], 'ksante+orianna': [], 'ksante+taliyah': ['orianna'],
  }],
  [false, 'gragas', {
    'orianna+ornn': [], 'ornn+renekton': ['orianna'], 'ornn+taliyah': ['orianna'],
    'ksante+orianna': [], 'ksante+renekton': ['orianna'], 'ksante+taliyah': ['orianna'],
  }],
  [false, 'orianna', {
    'gragas+renekton': ['ornn'], 'gragas+taliyah': ['ornn', 'renekton'], 'ornn+renekton': ['gragas'],
    'ornn+taliyah': ['gragas', 'renekton'], 'ksante+renekton': ['gragas', 'ornn'], 'ksante+taliyah': ['gragas', 'ornn', 'renekton'],
  }],
  [false, 'ornn', {
    'gragas+orianna': [], 'gragas+renekton': ['orianna'], 'gragas+taliyah': ['orianna'],
    'ksante+orianna': [], 'ksante+renekton': ['orianna'], 'ksante+taliyah': ['orianna'],
  }],
]

const CASES = EXPECTED.flatMap(([mid, fourth, rows]) =>
  Object.entries(rows).map(([pair, finishes]) => ({ mid, fourth, pair, finishes })),
)

describe('48 availability outcomes', () => {
  it('lists exactly 48', () => expect(CASES).toHaveLength(48))

  it.each(CASES)('our Gragas mid $mid, $fourth fourth, they take $pair', ({ mid, fourth, pair, finishes }) => {
    const input = fixture(mid)
    const found = new Engine(input).analysePair(fourth, pair.split('+') as [string, string])
    expect([...found.finishes].sort()).toEqual(finishes)
    expect(refFinishes(input, fourth, pair.split('+'))).toEqual(finishes)
  })

  it.each(EXPECTED)('our Gragas mid %s, %s fourth: exact set of pairs', (mid, fourth, rows) => {
    const input = fixture(mid)
    const result = new Engine(input).analyseFourth(fourth)
    expect(result.pairs.map((p) => key(p.pair)).sort()).toEqual(Object.keys(rows).sort())
    expect(refPairs(input, fourth).map(key).sort()).toEqual(Object.keys(rows).sort())
  })
})

describe('summary counts', () => {
  it.each([
    ['renekton', 1, 3, 3, 3], ['gragas', 0, 2, 2, 4], ['orianna', 0, 2, 0, 2], ['ornn', 1, 3, 2, 4],
  ])('%s fourth', (fourth, none, one, noneOff, oneOff) => {
    const on = new Engine(fixture(true)).analyseFourth(fourth)
    const off = new Engine(fixture(false)).analyseFourth(fourth)
    expect([on.pairs.length, on.noFinish, on.oneFinish]).toEqual([6, none, one])
    expect([off.pairs.length, off.noFinish, off.oneFinish]).toEqual([6, noneOff, oneOff])
  })
})
