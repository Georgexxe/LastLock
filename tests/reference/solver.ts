/**
 * A deliberately slow second solver used only to check the production engine.
 *
 * It shares no code with src/engine. Lineups come from trying all 120 orders of five champions. Verdicts come from the
 * definitions, and missing facts are settled by trying every way of filling them in.
 */
export const REF_ROLES = ['top', 'jungle', 'mid', 'bot', 'support'] as const
type R = (typeof REF_ROLES)[number]

export interface RefSide {
  locked: string[]
  pools: Record<R, string[]>
  pins: Record<string, R>
}
export interface RefProblem {
  available: string[]
  us: RefSide
  them: RefSide
  lanes: R[]
  matchups: Record<string, 'prepared' | 'unprepared' | 'unknown'>
}

function permutations<T>(items: T[]): T[][] {
  if (items.length < 2) return [items]
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]))
}
const ORDERS = permutations([0, 1, 2, 3, 4])

/** Each lineup is a list of five champions in role order. */
export function refLineups(side: RefSide, added: string[]): string[][] {
  const five = [...side.locked, ...added]
  if (new Set(five).size !== 5) return []
  return ORDERS.map((order) => order.map((i) => five[i]!)).filter((lineup) =>
    lineup.every((champion, i) => {
      const role = REF_ROLES[i]!
      const pin = side.pins[champion]
      return side.pools[role].includes(champion) && (pin === undefined || pin === role)
    }),
  )
}

export function refPairs(problem: RefProblem, fourth: string): string[][] {
  const pool = problem.available.filter((c) => c !== fourth)
  const out: string[][] = []
  for (const a of pool) for (const b of pool) if (a < b && refLineups(problem.them, [a, b]).length) out.push([a, b])
  return out
}

export function refFinishes(problem: RefProblem, fourth: string, pair: string[] = []): string[] {
  return problem.available
    .filter((c) => c !== fourth && !pair.includes(c) && refLineups(problem.us, [fourth, c]).length > 0)
    .sort()
}

export type RefVerdict = 'covered' | 'split' | 'uncovered' | 'fails-either-way' | 'check' | 'no-finish' | 'blocked-earlier' | 'no-lineup'

/** Classification of a fully known sheet of actions (rows) by hidden lineups (columns). */
export function refClassify(grid: boolean[][]): 'covered' | 'split' | 'uncovered' {
  if (grid.some((row) => row.every(Boolean))) return 'covered'
  const columns = grid[0]!.map((_, c) => grid.some((row) => row[c]))
  return columns.every(Boolean) ? 'split' : 'uncovered'
}

export function refVerdict(problem: RefProblem, fourth: string, pair: string[]): RefVerdict {
  if (!refFinishes(problem, fourth).length) return 'blocked-earlier'
  const theirs = refLineups(problem.them, pair)
  if (!theirs.length) return 'no-lineup'
  const actions = refFinishes(problem, fourth, pair).flatMap((fifth) => refLineups(problem.us, [fourth, fifth]))
  if (!actions.length) return 'no-finish'
  const factsFor = (ours: string[], opp: string[]) =>
    problem.lanes.map((lane) => {
      const i = REF_ROLES.indexOf(lane)
      return `${lane}|${ours[i]}|${opp[i]}`
    })
  const missing = new Set<string>()
  for (const a of actions) for (const h of theirs) for (const f of factsFor(a, h)) if ((problem.matchups[f] ?? 'unknown') === 'unknown') missing.add(f)
  const list = [...missing]
  if (list.length > 12) throw new Error(`reference solver limited to 12 missing facts, got ${list.length}`)
  const seen = new Set<string>()
  for (let mask = 0; mask < 1 << list.length; mask++) {
    const yes = new Set(list.filter((_, i) => mask & (1 << i)))
    const grid = actions.map((a) => theirs.map((h) => factsFor(a, h).every((f) => problem.matchups[f] === 'prepared' || yes.has(f))))
    seen.add(refClassify(grid))
  }
  if (seen.size === 1) return [...seen][0] as RefVerdict
  return seen.has('covered') ? 'check' : 'fails-either-way'
}
