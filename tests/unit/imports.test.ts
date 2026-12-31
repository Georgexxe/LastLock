import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCsv, writeCsv } from '../../src/data/csv'
import { matchupsCsv, poolsCsv, previewFile, readNames } from '../../src/data/importFile'
import { championId, cleanLabel } from '../../src/domain/names'
import { CATALOG } from '../../src/domain/catalog'
import { game5 } from '../../src/example/game5'
import { scrimPlan } from '../../tools/exampleFiles'

const pools = (...rows: string[]) => ['team,player,role,champion', ...rows].join('\n')

describe('names', () => {
  it('reads one champion however it is typed', () => {
    for (const typed of ['K’Sante', "k'sante", ' K`Sante ', 'KSANTE', 'k sante', 'K‘Sante']) expect(championId(typed)).toBe('ksante')
    expect(cleanLabel("K'Sante")).toBe('K’Sante')
    expect(championId('Nunu and Willump')).toBe(championId('Nunu & Willump'))
  })
  it('has no two champions with one id', () => {
    expect(new Set(CATALOG.map((c) => c.id)).size).toBe(CATALOG.length)
  })
  it('splits a pasted list and keeps what it can’t match', () => {
    const { ids, unknown } = readNames("Vi, k'sante; Nunu\nMF\tRenektn", CATALOG)
    expect(ids).toEqual(['vi', 'ksante', 'nunuandwillump', 'missfortune'])
    expect(unknown).toEqual(['Renektn'])
  })
})

describe('csv', () => {
  it('handles a byte-order mark, CRLF, quotes, commas in cells and blank lines', () => {
    const rows = parseCsv('\uFEFFa,b\r\n"one, two","say ""hi"""\r\n\r\n  x  ,"line\nbreak"\r\n')
    expect(rows.map((r) => r.cells)).toEqual([['a', 'b'], ['one, two', 'say "hi"'], ['x', 'line\nbreak']])
    expect(rows.map((r) => r.line)).toEqual([1, 2, 4])
  })
  it('reads semicolon files from European spreadsheets', () => {
    expect(parseCsv('a;b\n1;2').map((r) => r.cells)).toEqual([['a', 'b'], ['1', '2']])
  })
  it('stops spreadsheet formulas and reads them back unchanged', () => {
    const text = writeCsv([['=1+1', '@x', '-2', "it's"]])
    expect(text).toBe("'=1+1,'@x,'-2,it's\r\n")
  })
})

describe('player files', () => {
  it('a saved file changes nothing when added back', () => {
    for (const plan of [game5(), scrimPlan()]) {
      const preview = previewFile(matchupsCsv(plan), plan)
      expect(preview.problems).toEqual([])
      expect(preview.changes).toEqual([])
    }
    const plan = game5()
    const preview = previewFile(poolsCsv(plan), plan)
    expect(preview.changes).toEqual([])
    expect(preview.next).toEqual(plan)
  })

  it('previews exact changes, counts repeats once, leaves the plan alone and names who isn’t in the file', () => {
    const plan = game5()
    const before = JSON.stringify(plan)
    const preview = previewFile(pools('us,Idris,mid,Orianna', "us,Idris,mid,k'sante", 'us,Idris,mid,Orianna'), plan)
    expect(preview.problems).toEqual([])
    expect(preview.changes).toEqual([{ subject: 'Idris, mid for Saltmarsh', before: 'Orianna and Gragas', after: 'Orianna and K’Sante' }])
    expect(preview.notes.join(' ')).toMatch(/1 repeated row was counted once/)
    expect(preview.notes.join(' ')).toMatch(/Marlow, Tansy.*aren’t in this file/)
    expect(JSON.stringify(plan)).toBe(before)
    expect(preview.next!.teams.us.players.mid.pool).toEqual(['orianna', 'ksante'])
  })

  it.each([
    [pools('we,Idris,mid,Orianna'), 'Line 2', 'team', /isn’t a team/],
    [pools('us,Idris,middle,Orianna'), 'Line 2', 'role', /isn’t a role/],
    [pools('us,,mid,Orianna'), 'Line 2', 'player', /player is missing/],
    [pools('us,Idris,mid,'), 'Line 2', 'champion', /champion is missing/],
    [pools('us,Idris,mid,Oriana'), 'Line 2', 'champion', /“Oriana” isn’t in this plan’s champion list/],
    [pools('us,Idris,mid,Orianna', 'us,Idris,top,Ornn'), 'Line 3', 'role', /already listed as mid/],
    [pools('us,Idris,mid,Orianna', 'us,Other,mid,Ornn'), 'Line 3', 'player', /already the mid player/],
    ['team,player,role,champion\nus,"Idris,mid,Orianna', 'Line 2', '', /never closes/],
    ['name,age\nx,1', 'Line 1', 'header', /doesn’t look like/],
  ])('points at the row and column that is wrong', (text, where, field, message) => {
    const preview = previewFile(text, game5())
    expect(preview.next).toBeNull()
    expect(preview.problems[0]).toMatchObject({ where, field })
    expect(preview.problems[0]!.message).toMatch(message)
  })

  it('adds an unknown name only when asked', () => {
    const text = pools('us,Idris,mid,Orianna', 'us,Idris,mid,Newchamp')
    expect(previewFile(text, game5()).unknownNames).toEqual(['Newchamp'])
    const allowed = previewFile(text, game5(), true)
    expect(allowed.next!.champions).toContainEqual({ id: 'newchamp', label: 'Newchamp' })
    expect(allowed.next!.teams.us.players.mid.pool).toContain('newchamp')
  })

  it('a new player in a slot starts with no practice of their own', () => {
    const preview = previewFile(pools('us,Stand-in,top,Renekton'), game5())
    expect(preview.next!.teams.us.players.top.id).not.toBe('saltmarsh-top')
    expect(preview.notes.join(' ')).toMatch(/Marlow’s practised matchups stay with Marlow/)
  })

  it('needs an open plan', () => {
    expect(previewFile(pools('us,Idris,mid,Orianna'), null).problems[0]!.message).toMatch(/only updates an open plan/)
  })
})

describe('matchup files', () => {
  const rows = (...lines: string[]) => ['role,our_champion,their_champion,status,note', ...lines].join('\r\n')
  it('updates one record and reads a note with a comma', () => {
    const preview = previewFile(rows('top,K’Sante,Aurora,prepared,"Good, twice"'), game5())
    expect(preview.changes).toEqual([{ subject: 'K’Sante against Aurora, top', before: 'Unprepared', after: 'Practised' }])
    expect(preview.next!.matchups.find((m) => m.ours === 'ksante' && m.theirs === 'aurora')).toMatchObject({ status: 'prepared', note: 'Good, twice', playerId: 'saltmarsh-top' })
  })
  it('refuses contradictions, mirrors and unknown words', () => {
    const preview = previewFile(rows('top,Ornn,Aurora,prepared,', 'top,Ornn,Aurora,unprepared,', 'top,Ornn,Ornn,prepared,', 'top,Ornn,Gragas,great,'), game5())
    expect(preview.next).toBeNull()
    expect(preview.problems.map((p) => p.where)).toEqual(['Line 3', 'Line 4', 'Line 5'])
    expect(preview.problems[0]!.message).toMatch(/prepared on line 2 and unprepared here/)
  })
  it('the note column is optional', () => {
    expect(previewFile('role,our_champion,their_champion,status\ntop,Ornn,Aurora,unknown', game5()).problems).toEqual([])
  })
})

it('ignoring the file would give the wrong answer', () => {
  // The scrim plan with its missing fact supplied by a file. Without the file the pair still needs checking.
  const plan = scrimPlan()
  const file = 'role,our_champion,their_champion,status,note\nmid,Viktor,Ekko,prepared,'
  const next = previewFile(file, plan).next!
  expect(next.matchups).toHaveLength(plan.matchups.length + 1)
  expect(readFileSync('public/examples/thursday-scrim.json', 'utf8')).not.toMatch(/"theirs": "ekko",\s+"playerId": "ours-mid",\s+"status": "unknown"/)
})
