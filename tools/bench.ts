import { ROLES, type MatchupStatus, type Role } from '../src/domain/types'
import { Engine } from '../src/engine/engine'
import type { Problem, Side } from '../src/engine/types'

/**
 * Times the engine on made-up rosters. Every player has `size` champions, a third of them shared with a neighbouring
 * role, and the picks already made can move one role over. Run it with `npm run bench`.
 */
function roster(size: number, lanes: Role[]): Problem {
  const side = (offset: number): Side => {
    const pools = Object.fromEntries(
      ROLES.map((role, r) => [
        role,
        Array.from({ length: size }, (_, i) => `c${offset + ((r * Math.ceil(size * 0.67) + i) % Math.ceil(size * 0.67 * 5))}`),
      ]),
    ) as Side['pools']
    // Three champions are already picked. Each belongs to its own role and can also move one role over.
    const locked = (['jungle', 'bot', 'support'] as const).map((role) => {
      const champion = `locked${offset}-${role}`
      pools[role].push(champion)
      pools[ROLES[(ROLES.indexOf(role) + 1) % ROLES.length]!].push(champion)
      return champion
    })
    return { pools, locked, pins: {} }
  }
  const us = side(0)
  const them = side(Math.ceil(size * 0.67 * 2.5))
  const all = [...new Set([...Object.values(us.pools), ...Object.values(them.pools)].flat())]
  const gone = new Set([...us.locked, ...them.locked])
  const matchups: Record<string, MatchupStatus> = {}
  let n = 7
  for (const lane of lanes) for (const a of us.pools[lane]) for (const b of them.pools[lane]) {
    n = (n * 1103515245 + 12345) % 2147483648
    matchups[`${lane}|${a}|${b}`] = n % 10 < 6 ? 'prepared' : n % 10 < 9 ? 'unprepared' : 'unknown'
  }
  return { available: all.filter((c) => !gone.has(c)), us, them, lanes, matchups }
}

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!

for (const [size, lanes] of [[3, ['top']], [8, ['top']], [8, ['top', 'mid']], [12, ['top', 'mid']]] as [number, Role[]][]) {
  const problem = roster(size, lanes)
  const times: number[] = []
  let fourths = 0
  let pairs = 0
  let single = 0
  for (let run = 0; run < 3; run++) {
    const started = performance.now()
    const engine = new Engine(problem)
    const candidates = engine.candidates()
    const results = candidates.map((c) => engine.analyseFourth(c))
    times.push(performance.now() - started)
    fourths = candidates.length
    pairs = results.reduce((sum, r) => sum + r.pairs.length, 0)
    const fresh = new Engine(problem)
    const first = results.find((r) => r.pairs.length)!
    const at = performance.now()
    fresh.analysePair(first.fourth, first.pairs[0]!.pair)
    single = performance.now() - at
  }
  console.log(`${size} champions per player, ${lanes.join(' and ')} checked: ${fourths} fourth picks, ${pairs} pair analyses in ${median(times).toFixed(0)} ms (median of 3). One pair on a fresh engine: ${single.toFixed(1)} ms.`)
}
