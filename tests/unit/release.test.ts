import { describe, it, expect, vi } from 'vitest'
import { findRecord, setMatchup, toggleDrill, toggleShortlist } from '../../src/app/edits'
import { reduce, emptyState, workspace } from '../../src/app/state'
import { savePlan } from '../../src/app/storage'
import { game5 } from '../../src/example/game5'
import { scoutingFiles } from '../../src/example/scouting'
import { previewFile } from '../../src/data/importFile'
import { parsePlan } from '../../src/data/parsePlan'
import { openFiles } from '../../src/data/uploads'
import { readMatchHistory } from '../../src/data/matchHistory'
import { errorsIn, validatePlan } from '../../src/domain/validate'

const pool = "team,player,role,champion\nus,Teo,top,Renekton\nus,Teo,top,Ornn\nus,Teo,top,K'Sante\n"
const notes = "role,our_champion,their_champion,status,note\ntop,Renekton,Gragas,prepared,Checked today\n"
const matchup = { role: 'top', ours: 'renekton', theirs: 'gragas' } as const

describe('Player changes', () => {
  it('keeps both histories through CSV, manual entry, JSON and undo', () => {
    const first = toggleDrill(toggleShortlist(game5(), matchup, true), matchup, true)
    const replacement = previewFile(pool, first).next!
    expect(findRecord(first, matchup)).toBeDefined()
    expect(findRecord(replacement, matchup)).toBeUndefined()
    expect([...replacement.shortlist, ...replacement.drills].filter(m => m.role === 'top')).toEqual([])
    for (const plan of [previewFile(notes, replacement).next!, setMatchup(replacement, matchup, 'prepared', 'Checked today')]) {
      expect(errorsIn(validatePlan(plan))).toEqual([])
      expect(plan.matchups.length).toBe(first.matchups.length + 1)
      const parsed = parsePlan(JSON.stringify(plan))
      expect(parsed.ok && findRecord(parsed.plan, matchup)?.note).toBe('Checked today')
      const start = reduce(emptyState, { type: 'open-own', plan: first, screen: 'edit' })
      const changed = reduce(start, { type: 'edit', label: 'substitute', change: () => plan })
      expect(workspace(reduce(changed, { type: 'undo' }))!.plan.teams.us.players.top.id).toBe(first.teams.us.players.top.id)
      expect(errorsIn(validatePlan({ ...plan, matchups: [...plan.matchups, { ...findRecord(plan, matchup)!, status: 'unprepared' }] })).length).toBeGreaterThan(0)
    }
  })
})

it('keeps licensed sessions out of the personal plan and its undo history', () => {
  const initial = reduce(emptyState, { type: 'open-own', plan: game5(), screen: 'edit' })
  const temporary = reduce(initial, { type: 'edit', label: 'scout', change: p => ({...p, source: {...p.source, kind: 'licensed-local'} }) })
  expect(temporary.active).toBe('temporary')
  expect(temporary.own).toBe(initial.own)
  const storage = { setItem: vi.fn(), removeItem: vi.fn() }
  vi.stubGlobal('localStorage', storage)
  try {
    expect(savePlan(workspace(temporary)!.plan)).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(storage.removeItem).not.toHaveBeenCalled()
    expect(workspace(reduce(temporary, { type: 'resume' }))).toBe(initial.own)
  } finally { vi.unstubAllGlobals() }
})

it('distinguishes missing, unknown and deliberately empty participation selections', () => {
  const files = scoutingFiles().map(f => f.text)
  const games = (texts: string[], played?: string[]) => {
    const result = readMatchHistory(texts, { before: '2030-01-01', played })
    return result.ok && result.report.games.length
  }
  const mixed = files.map(s => s.replace(',played,', ',benched,'))
  expect([games(mixed), games(mixed, ['played']), games(mixed, [])]).toEqual([12, 11, 0])
  for (const value of ['', 'unknown']) {
    const changed = files.map(f => f.replaceAll(',played,', ',' + value + ','))
    expect(games(changed, [value])).toBe(12)
    expect(games(changed, [])).toBe(0)
  }
})

it('checks count and byte limits before reading payloads', async () => {
  const file = new File(['a,b'], 'plan.csv')
  const body = vi.spyOn(file, 'text')
  await expect(openFiles([file,file,file])).rejects.toThrow(/one plan/)
  Object.defineProperty(file, 'size', { value: 1_000_001, configurable: true })
  await expect(openFiles([file])).rejects.toThrow(/1 MB/)
  Object.defineProperty(file, 'size', { value: 34_000_000 })
  await expect(openFiles([file], true)).rejects.toThrow(/32 MB/)
  expect(body).not.toHaveBeenCalled()
})
