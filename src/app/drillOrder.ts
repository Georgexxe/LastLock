import type { ChampionId, Matchup } from '../domain/types'

/** Lead with the coach's lock. Keep alternatives in their original order. */
export function drillOrder(choices: readonly Matchup[], locked: ChampionId | null): Matchup[] {
  if (locked === null) return [...choices]

  const selected: Matchup[] = []
  const alternatives: Matchup[] = []
  for (const drill of choices) {
    if (drill.ours === locked) selected.push(drill)
    else alternatives.push(drill)
  }
  return [...selected, ...alternatives]
}
