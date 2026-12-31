import { describe, expect, it } from 'vitest'
import { coverageWords } from '../../src/app/language'
import type { FourthResult } from '../../src/engine/types'

const result = (covered: number, total: number) => ({ covered, pairs: Array.from({ length: total }) }) as unknown as FourthResult

describe('how many pairs we can answer', () => {
  it.each([
    [0, 6, 'None of their 6 pairs has a prepared answer'],
    [1, 3, '1 of their 3 pairs has a prepared answer'],
    [5, 6, '5 of their 6 pairs have a prepared answer'],
    [6, 6, 'All 6 of their pairs have a prepared answer'],
    [1, 1, 'Their only pair has a prepared answer'],
    [0, 0, 'No pair fits the champions you expect from them'],
  ])('%i of %i', (covered, total, words) => expect(coverageWords(result(covered, total))).toBe(words))

  it('says what would be true while a matchup is only being tried', () => {
    expect(coverageWords(result(6, 6), true)).toBe('All 6 of their pairs would have a prepared answer')
    expect(coverageWords(result(1, 3), true)).toBe('1 of their 3 pairs would have a prepared answer')
  })
})
