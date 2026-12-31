import type { Champion, ChampionId } from './types'

/**
 * Folds a typed name to its canonical id: case, accents, spacing, punctuation and both kinds of apostrophe are
 * ignored, so "K’Sante", "k'sante" and " KSANTE " are one champion.
 */
export function championId(name: string): ChampionId {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

/** Trims a name for display. Letters, marks and the typographic apostrophe are kept; control characters are not. */
export function cleanLabel(name: string): string {
  return name
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/(\p{L})['`´‘](\p{L})/gu, '$1’$2')
    .trim()
    .slice(0, 40)
}

export class Names {
  private readonly labels: Map<ChampionId, string>

  constructor(champions: readonly Champion[]) {
    this.labels = new Map(champions.map((champion) => [champion.id, champion.label]))
  }

  of(id: ChampionId): string {
    return this.labels.get(id) ?? id
  }

  /** "Gragas and Aurora", "Gragas, Aurora and Ornn". */
  list(ids: readonly ChampionId[], joiner = 'and'): string {
    return joinWords(ids.map((id) => this.of(id)), joiner)
  }
}

export function joinWords(words: readonly string[], joiner = 'and'): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} ${joiner} ${words.at(-1)}`
}
