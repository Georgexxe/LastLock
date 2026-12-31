import { describe, expect, it } from 'vitest'
import { drillOrder } from '../../src/app/drillOrder'
import type { Matchup } from '../../src/domain/types'

const renekton: Matchup = { role: 'top', ours: 'renekton', theirs: 'aurora' }
const ornn: Matchup = { role: 'top', ours: 'ornn', theirs: 'gragas' }
const ksante: Matchup = { role: 'top', ours: 'ksante', theirs: 'aurora' }
const choices = Object.freeze([renekton, ornn, ksante])

describe('Scrim planning', () => {
  it('puts the locked pick first without losing the alternatives', () => {
    expect(drillOrder(choices, 'ksante')).toEqual([ksante, renekton, ornn])
    expect(choices).toEqual([renekton, ornn, ksante])
  })

  it('keeps ties stable across roles and opponents', () => {
    const mid: Matchup = { role: 'mid', ours: 'sylas', theirs: 'ekko' }
    const next = { ...mid, theirs: 'akali' }
    expect(drillOrder([ornn, mid, ksante, next], 'sylas')).toEqual([mid, next, ornn, ksante])
  })

  it('keeps the existing order when the pick is open or missing', () => {
    expect(drillOrder(choices, null)).toEqual(choices)
    expect(drillOrder(choices, 'vi')).toEqual(choices)
    expect(drillOrder([], 'vi')).toEqual([])
  })
})
