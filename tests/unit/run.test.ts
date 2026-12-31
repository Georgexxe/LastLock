import { describe, expect, it } from 'vitest'
import { setInPool } from '../../src/app/edits'
import { firstWeakness, fourthPicks, lockIn, nextPair, review, ROUND, showLanes, startRun, type Run } from '../../src/app/run'
import { emptyState, needsFourth, reduce, workspace, type Action, type AppState } from '../../src/app/state'
import { toProblem } from '../../src/domain/problem'
import { MATCHUP_STATUSES, matchupKey, pairKey, ROLES, type Plan } from '../../src/domain/types'
import { Engine } from '../../src/engine/engine'
import { game5 } from '../../src/example/game5'
import { random } from '../fixtures/problems'
import { refFinishes, refLineups, refPairs, refVerdict } from '../reference/solver'

const act = (state: AppState, ...actions: Action[]) => actions.reduce(reduce, state)
const plan = (state: AppState) => workspace(state)!.plan
const example = () => act(emptyState, { type: 'open-example' })

/** Plays a whole round, taking the option that `choose` points at. */
function play(on: Plan, fourth: string, choose: (count: number, turn: number) => number, before = 0): Run {
  const engine = new Engine(toProblem(on))
  let run = startRun(on, fourth, before)!
  while (!run.done) {
    const { answers } = engine.analysePair(fourth, run.pairs[run.at]!)
    if (answers.length) {
      const option = answers[choose(answers.length, run.at) % answers.length]!
      run = lockIn(run, { champion: option.fifth, assignment: option.assignments[0]! })
    }
    run = nextPair(showLanes(run))
  }
  return run
}

/** Game 5 with every recorded matchup dealt again. */
function shuffled(seed: number): Plan {
  const next = random(seed)
  const base = game5()
  return { ...base, matchups: base.matchups.map((record) => ({ ...record, status: MATCHUP_STATUSES[Math.floor(next() * 3)]! })) }
}

describe('a round', () => {
  it('starts with the pair already on the board and shows every expected pair once', () => {
    const run = startRun(game5(), 'orianna')!
    expect(pairKey(run.pairs[0]!)).toBe(pairKey(['gragas', 'aurora']))
    const expected = refPairs(toProblem(game5()), 'orianna').map((pair) => pairKey(pair as [string, string]))
    expect(run.pairs.map(pairKey).sort()).toEqual(expected.sort())
    expect(run).toMatchObject({ at: 0, shown: false, done: false, total: expected.length })
  })

  it('cannot start on a fourth pick we can’t make', () => {
    expect(startRun(game5(), 'nobody')).toBeNull()
    expect(startRun(setInPool(game5(), 'us', 'mid', 'gragas', false), 'gragas')).toBeNull()
  })

  it('takes one pick per pair and never a second one', () => {
    const run = startRun(game5(), 'orianna')!
    const first = { champion: 'ornn', assignment: { top: 'ornn', jungle: 'skarner', mid: 'orianna', bot: 'missfortune', support: 'leona' } }
    const once = lockIn(run, first)
    expect(once.picks[0]).toBe(first)
    expect(lockIn(once, { ...first, champion: 'renekton' })).toBe(once)
  })

  it('cuts a long list into rounds that together show every pair, with gaps in each full round', () => {
    const wide = structuredClone(game5())
    const extra = ['shen', 'sett', 'gnar', 'camille', 'jax', 'fiora']
    wide.teams.them.players.top.pool.push(...extra)
    wide.teams.them.players.mid.pool.push('ahri', 'azir', 'syndra')
    const { total } = startRun(wide, 'orianna')!
    expect(total).toBeGreaterThan(ROUND)
    const seen = new Set<string>()
    for (let before = 0; before < total; before += ROUND) {
      const run = startRun(wide, 'orianna', before)!
      expect(run.pairs.length).toBeLessThanOrEqual(ROUND)
      for (const pair of run.pairs) seen.add(pairKey(pair))
      expect(startRun(wide, 'orianna', before)).toEqual(run)
    }
    expect(seen.size).toBe(total)
  })
})

describe('what caught us, checked by the slow second solver', () => {
  it('agrees on every outcome and every repair for 30 dealt practice sheets', () => {
    const met: Record<string, number> = {}
    let repairs = 0
    for (let seed = 1; seed <= 30; seed += 1) {
      const on = shuffled(seed)
      const problem = toProblem(on)
      const next = random(seed + 500)
      for (const fourth of fourthPicks(on)) {
        for (const entry of review(on, play(on, fourth, () => Math.floor(next() * 7)))) {
          const where = `seed ${seed}, ${fourth}, ${entry.pair.join(' and ')}`
          met[entry.outcome] = (met[entry.outcome] ?? 0) + 1
          if (!entry.pick) {
            expect(refFinishes(problem, fourth, entry.pair), where).toEqual([])
            continue
          }
          const { assignment } = entry.pick
          const met_ = refLineups(problem.them, entry.pair).map((lineup) =>
            problem.lanes.map((lane) => problem.matchups[`${lane}|${assignment[lane]}|${lineup[ROLES.indexOf(lane)]}`] ?? 'unknown'))
          const status = met_.flat()
          expect(entry.outcome, where).toBe(status.includes('unprepared') ? 'caught' : status.includes('unknown') ? 'unsure' : 'held')

          const covered = refVerdict(problem, fourth, entry.pair) === 'covered'
          expect(entry.better !== null, where).toBe(covered && entry.outcome !== 'held')
          if (entry.outcome === 'held' || covered) continue
          const promised = new Set(entry.repairs.map(matchupKey))
          const expected = new Set<string>()
          repairs += promised.size
          for (const lane of problem.lanes) for (const ours of problem.us.pools[lane]) for (const theirs of problem.them.pools[lane]) {
            const change = matchupKey({ role: lane, ours, theirs })
            const after = refVerdict({ ...problem, matchups: { ...problem.matchups, [change]: 'prepared' } }, fourth, entry.pair)
            if (after === 'covered') expected.add(change)
          }
          // Compare both directions, including any stray suggestions outside the pools.
          expect(promised, where).toEqual(expected)
          expect(entry.repairs, where).toHaveLength(expected.size)
        }
      }
    }
    for (const outcome of ['held', 'caught', 'unsure']) expect(met[outcome] ?? 0, outcome).toBeGreaterThan(50)
    expect(repairs).toBeGreaterThan(50)
  }, 180_000) // The independent solver enumerates every completion across all 30 sheets.

  it('shows a known failure before a missing answer', () => {
    const cell = (status: 'prepared' | 'unprepared' | 'unknown') => ({ status, unprepared: [], unknown: [] })
    const answer = (...statuses: ('prepared' | 'unprepared' | 'unknown')[]) => ({ cells: statuses.map(cell) }) as unknown as Parameters<typeof firstWeakness>[0]
    expect(firstWeakness(answer('unknown', 'unprepared'))).toBe(1)
    expect(firstWeakness(answer('prepared', 'unknown'))).toBe(1)
    expect(firstWeakness(answer('prepared', 'prepared'))).toBe(-1)
  })

  it('leaves out pairs that were never reached', () => {
    const run = startRun(game5(), 'orianna')!
    expect(review(game5(), run)).toEqual([])
    expect(review(game5(), { ...run, at: 2 })).toHaveLength(2)
  })
})

describe('the run-through and the plan', () => {
  it('opens from the example and leaves its plan alone', () => {
    const state = example()
    expect(state.screen).toBe('run')
    expect(plan(state)).toEqual(game5())
    const played = act(state, { type: 'view', view: { run: play(game5(), 'orianna', () => 0) } })
    expect(plan(played)).toEqual(game5())
    expect(workspace(played)!.past).toEqual([])
  })

  it('ends when players or picks change, and carries on when only notes or drills do', () => {
    const state = example()
    const edit = (change: (p: Plan) => Plan) => act(state, { type: 'edit', label: 'x', change }).view.run
    expect(edit((p) => setInPool(p, 'them', 'top', 'gragas', false))).toBeNull()
    expect(edit((p) => ({ ...p, lanesChecked: [] }))).toBeNull()
    expect(edit((p) => ({ ...p, drills: [{ role: 'top', ours: 'ornn', theirs: 'gragas', note: '' }] }))).not.toBeNull()
  })

  it('puts the pair being looked at on the board, with the pick that was locked', () => {
    const run = { ...play(game5(), 'orianna', () => 0), at: 1 }
    const state = act(example(), { type: 'closer', run })
    expect(state.screen).toBe('rehearse')
    expect(pairKey(plan(state).line.reply!)).toBe(pairKey(run.pairs[1]!))
    expect(plan(state).line.fifth).toEqual(run.picks[1])
    expect(act(example(), { type: 'to-sheet', run }).screen).toBe('sheet')
  })

  it('asks for our fourth pick first when the plan has none, or one that is gone', () => {
    const none: Plan = { ...game5(), line: { fourth: null, reply: null, fifth: null } }
    expect(needsFourth(none)).toBe(true)
    expect(needsFourth(game5())).toBe(false)
    const state = act(emptyState, { type: 'open-own', plan: none, screen: 'edit' }, { type: 'run' })
    expect(state).toMatchObject({ screen: 'run', view: { run: null } })
  })

  it('goes to the board when no lane is checked, because nothing could catch us', () => {
    const state = act(emptyState, { type: 'open-own', plan: { ...game5(), lanesChecked: [] }, screen: 'edit' }, { type: 'run' })
    expect(state.screen).toBe('rehearse')
  })
})
