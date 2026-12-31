import Ajv from 'ajv/dist/2020'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { exampleFiles, scrimPlan } from '../../tools/exampleFiles'
import { parsePlan, writePlan } from '../../src/data/parsePlan'
import { switchSeats } from '../../src/app/edits'
import { toProblem } from '../../src/domain/problem'
import { emptyPlan } from '../../src/domain/plan'
import type { Plan } from '../../src/domain/types'
import { errorsIn, validatePlan } from '../../src/domain/validate'
import { Engine } from '../../src/engine/engine'
import { game5 } from '../../src/example/game5'

const messages = (plan: Plan) => errorsIn(validatePlan(plan)).map((issue) => issue.message)
const changed = (change: (plan: Plan) => void, base = game5()): Plan => {
  const plan = structuredClone(base)
  change(plan)
  return plan
}
const open = (text: string) => {
  const result = parsePlan(text)
  if (!result.ok) throw new Error(JSON.stringify(result.problems))
  return result.plan
}

describe('checking a plan', () => {
  it('accepts the example and the second scenario', () => {
    expect(messages(game5())).toEqual([])
    expect(messages(scrimPlan())).toEqual([])
  })

  it.each<[string, (plan: Plan) => void, RegExp]>([
    ['a pick both teams have', (p) => (p.picks.them[0] = p.picks.us[0]!), /Skarner is picked twice/],
    ['a pick that is banned', (p) => (p.picks.us[0] = p.bans.them[0]!), /Mel is banned in this game/],
    ['a pick used in an earlier game', (p) => (p.picks.us[0] = 'aatrox'), /Aatrox was used in game 1, so it is gone/],
    ['the same ban twice', (p) => (p.bans.them[0] = p.bans.us[0]!), /Yunara is banned twice/],
    ['a missing ban', (p) => p.bans.us.pop(), /Enter five bans/],
    ['a champion reused across games', (p) => (p.games[2]!.picks.us[0] = 'aatrox'), /Aatrox was used in game 1, so nobody could pick it in game 3/],
    ['a short earlier game', (p) => p.games[1]!.picks.them.pop(), /Enter five picks here. There are 4/],
    ['a series that is already over', (p) => (p.games[1]!.winner = 'us'), /already won 3 games|already won the series/],
    ['too many games', (p) => (p.bestOf = 3), /A best of 3 has no game 5/],
    ['picking first', (p) => (p.firstPick = 'us'), /Switch seats/],
    ['an empty player', (p) => (p.teams.them.players.mid.pool = []), /at least one champion you expect/],
    ['a locked pick nobody has', (p) => (p.teams.us.players.jungle.pool = ['vi']), /Say who took Skarner/],
    ['two locked picks in one role', (p) => { p.teams.us.players.bot.pool = ['missfortune', 'leona']; p.teams.us.players.support.pool = ['ornn'] }, /Miss Fortune and Leona can only go bot/],
    ['a pin outside the pool', (p) => (p.teams.us.pins = { orianna: 'top' }), /Orianna is fixed to top, but Marlow doesn’t have it/],
    ['two champions pinned to one role', (p) => (p.teams.us.pins = { orianna: 'mid', gragas: 'mid' }), /both fixed to mid/],
    ['a mirror matchup', (p) => (p.matchups[0]!.theirs = p.matchups[0]!.ours), /can’t play against itself/],
  ])('reports %s', (_, change, expected) => {
    expect(messages(changed(change)).join('\n')).toMatch(expected)
  })

  it('treats a skipped ban as a choice, not a gap', () => {
    expect(messages(changed((p) => (p.bans.us[4] = null)))).toEqual([])
    // Gwen is available again, because nobody banned her.
    expect(toProblem(changed((p) => (p.bans.us[4] = null))).available).toContain('gwen')
  })

  it('brings a banned champion back for the next game and keeps an earlier pick out', () => {
    const next = changed((p) => {
      p.bestOf = 5
      p.games = p.games.slice(0, 3)
    })
    const free = toProblem(next).available
    expect(free).toContain('ambessa')
    expect(free).not.toContain('aatrox')
    const later = toProblem(changed((p) => (p.bans = { us: [null, null, null, null, null], them: [null, null, null, null, null] }))).available
    expect(later).toContain('yunara')
  })

  it('takes this game’s bans and picks out of the draft, even when a player has them', () => {
    const plan = changed((p) => p.teams.us.players.top.pool.push('mel', 'skarner'))
    const free = toProblem(plan).available
    for (const id of ['mel', 'gwen', 'skarner', 'leesin']) expect(free).not.toContain(id)
    expect(new Engine(toProblem(plan)).candidates()).not.toContain('mel')
  })

  it('gives the same results on either side of the map', () => {
    const blue = toProblem(changed((p) => (p.ourSide = 'blue')))
    expect(blue).toEqual(toProblem(game5()))
    expect(toProblem(changed((p) => (p.ourSide = null)))).toEqual(blue)
  })

  it('switching seats twice returns the same draft, and clears practice that belonged to the other players', () => {
    const once = switchSeats(game5())
    expect(once.firstPick).toBe('us')
    expect(once.teams.us.name).toBe('Quarry Hill')
    expect(once.matchups).toEqual([])
    const twice = switchSeats(once)
    expect(twice.teams).toEqual(game5().teams)
    expect(twice.games).toEqual(game5().games)
  })

  it('stops counting practice when the player is replaced', () => {
    const plan = changed((p) => (p.teams.us.players.top.id = 'someone-new'))
    expect(new Engine(toProblem(plan)).analysePair('orianna', ['gragas', 'aurora']).verdict).toBe('check')
    expect(validatePlan(plan).some((issue) => issue.level === 'note' && /recorded for a different top player/.test(issue.message))).toBe(true)
  })

  it('an empty plan has work left and no result to show', () => {
    for (const kind of ['quick', 'series'] as const) {
      const plan = emptyPlan(kind)
      expect(errorsIn(validatePlan(plan)).length).toBeGreaterThan(0)
      expect(plan.teams.us.name + plan.title + plan.matchups.length).toBe('0')
      expect(plan.line).toEqual({ fourth: null, reply: null, fifth: null })
    }
  })
})

describe('plan files', () => {
  const schema = JSON.parse(readFileSync('public/schema/lastlock-plan-v2.schema.json', 'utf8'))
  const check = new Ajv({ strict: true, allowUnionTypes: true }).compile(schema)

  it('the published examples match the code that makes them, and match the schema', () => {
    for (const [name, text] of Object.entries(exampleFiles())) {
      expect(readFileSync(`public/examples/${name}`, 'utf8'), name).toBe(text)
      if (name.endsWith('.json')) expect(check(JSON.parse(text)), JSON.stringify(check.errors)).toBe(true)
    }
  })

  it('save, open, save again gives the same file and the same decision', () => {
    for (const plan of [game5(), scrimPlan()]) {
      plan.coachNote = 'Line one\nLine two'
      const again = open(writePlan(plan))
      expect(again).toEqual(plan)
      const pair = plan.line.reply!
      expect(new Engine(toProblem(again)).analysePair(plan.line.fourth!, pair)).toEqual(new Engine(toProblem(plan)).analysePair(plan.line.fourth!, pair))
    }
  })

  it.each([
    ['not JSON', '{"schemaVersion": 2,', /isn’t readable/],
    ['empty', '', /empty/],
    ['a list', '[]', /one plan/],
    ['an older version', '{"schemaVersion": 1}', /version 1/],
    ['no version', '{}', /doesn’t say which plan version/],
  ])('explains a file that is %s', (_, text, expected) => {
    const result = parsePlan(text)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problems[0]!.message).toMatch(expected)
  })

  it('reports every bad field with its place in the file', () => {
    const raw = JSON.parse(writePlan(game5()))
    raw.bestOf = 4
    raw.teams.us.players.mid.pool[1] = 'nobody'
    raw.matchups[2].status = 'maybe'
    delete raw.teams.them.players.bot
    const result = parsePlan(JSON.stringify(raw))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.problems.map((p) => p.path)).toEqual(expect.arrayContaining(['bestOf', 'teams.us.players.mid.pool[1]', 'matchups[2].status', 'teams.them.players.bot']))
    }
  })

  it('keeps hostile names as text and drops unknown fields', () => {
    const raw = JSON.parse(writePlan(game5()))
    raw.title = '<img src=x onerror=alert(1)>'
    raw.extra = { __proto__: { polluted: true } }
    raw.teams.us.pins = JSON.parse('{"__proto__": "top"}')
    const result = parsePlan(JSON.stringify(raw))
    expect(result.ok).toBe(false)
    raw.teams.us.pins = {}
    const plan = open(JSON.stringify(raw))
    expect(plan.title).toBe('<img src=x onerror=alert(1)>')
    expect(plan).not.toHaveProperty('extra')
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('refuses files that are too large and lists that are too long', () => {
    expect(parsePlan(`{"a":"${'x'.repeat(1_000_001)}"}`).ok).toBe(false)
    const raw = JSON.parse(writePlan(game5()))
    raw.matchups = Array.from({ length: 3001 }, () => raw.matchups[0])
    expect(parsePlan(JSON.stringify(raw)).ok).toBe(false)
  })

  it('will not write a plan that contains licensed match data, or trust a file that claims to', () => {
    const plan = game5()
    plan.source = { kind: 'licensed-local', label: '' }
    expect(() => writePlan(plan)).toThrow(/stay on this device/)
    const raw = { ...JSON.parse(writePlan(game5())), source: { kind: 'licensed-local' } }
    expect(open(JSON.stringify(raw)).source.kind).toBe('manual')
  })
})

describe('the second scenario', () => {
  it('uses other champions, another lane, and reaches its own answers', () => {
    const plan = open(readFileSync('public/examples/thursday-scrim.json', 'utf8'))
    const inPlay = (p: Plan) => new Set(Object.values(p.teams).flatMap((t) => Object.values(t.players).flatMap((x) => x.pool)))
    const sample = inPlay(game5())
    for (const id of inPlay(plan)) expect(sample.has(id), id).toBe(false)
    const run = (p: Plan) => new Engine(toProblem(p)).analysePair('sejuani', ['sylas', 'ekko'])
    expect(run(plan)).toMatchObject({ verdict: 'check', missing: [{ role: 'mid', ours: 'viktor', theirs: 'ekko' }] })
    const settle = (status: 'prepared' | 'unprepared') =>
      changed((p) => p.matchups.push({ role: 'mid', ours: 'viktor', theirs: 'ekko', playerId: 'ours-mid', status, note: '' }), plan)
    expect(run(settle('unprepared')).verdict).toBe('split')
    expect(run(settle('prepared')).verdict).toBe('covered')
    expect(run(settle('prepared')).witnessFifth).toBe('viktor')
  })
})
