import { describe, expect, it } from 'vitest'
import { AnalysisClient, type Port } from '../../src/analysis/client'
import { runAnalysis, type AnalysisRequest } from '../../src/analysis/protocol'
import { setInPool, setMatchup, settle, takeFifth, takeFourth, takeReply, toggleDrill, toggleShortlist } from '../../src/app/edits'
import { emptyState, reduce, workspace, type Action, type AppState } from '../../src/app/state'
import { emptyPlan } from '../../src/domain/plan'
import { toProblem } from '../../src/domain/problem'
import { game5 } from '../../src/example/game5'
import { scrimPlan } from '../../tools/exampleFiles'

const run = (state: AppState, ...actions: Action[]) => actions.reduce(reduce, state)
const plan = (state: AppState) => workspace(state)!.plan
const matchup = { role: 'top', ours: 'ksante', theirs: 'aurora' } as const

describe('starting and leaving', () => {
  it('starts with nothing at all', () => {
    expect(emptyState).toMatchObject({ screen: 'start', own: null, example: null, active: null })
  })
  it('the example never touches the coach’s own plan', () => {
    const own = run(emptyState, { type: 'open-own', plan: scrimPlan(), screen: 'edit' })
    const before = own.own
    const later = run(own, { type: 'open-example' }, { type: 'edit', label: 'x', change: (p) => setInPool(p, 'us', 'mid', 'gragas', false) }, { type: 'reset' })
    expect(later.own).toBe(before)
    expect(plan(later)).toEqual(game5())
    expect(plan(run(later, { type: 'resume' }))).toEqual(settle(scrimPlan()))
  })
  it('a new rehearsal has no teams, picks or lanes chosen', () => {
    const state = run(emptyState, { type: 'open-own', plan: emptyPlan('quick'), screen: 'edit' })
    expect(plan(state).lanesChecked).toEqual([])
    expect(plan(state).title).toBe('')
  })
})

describe('changing the draft', () => {
  const start = run(emptyState, { type: 'open-example' })
  const pick = (id: string) => (p: ReturnType<typeof game5>) => takeFifth(p, id, { top: id, jungle: 'skarner', mid: 'orianna', bot: 'missfortune', support: 'leona' })

  it('taking one of their pair clears the pair and our last pick', () => {
    const state = run(start, { type: 'edit', label: 'a', change: pick('ornn') }, { type: 'edit', label: 'b', change: (p) => takeFourth(p, 'gragas') })
    expect(plan(state).line).toEqual({ fourth: 'gragas', reply: null, fifth: null })
    expect(state.view.trail.at(-1)).toMatchObject({ fourth: 'orianna', reply: ['gragas', 'aurora'] })
  })
  it('keeps a pair that is still possible', () => {
    const p = takeFourth(takeReply(game5(), ['aurora', 'taliyah']), 'ornn')
    expect(p.line).toEqual({ fourth: 'ornn', reply: ['aurora', 'taliyah'], fifth: null })
  })
  it('drops a last pick that the players can no longer make, and nothing else', () => {
    const chosen = pick('renekton')(game5())
    expect(chosen.line.fifth?.champion).toBe('renekton')
    const after = setInPool(chosen, 'us', 'top', 'renekton', false)
    expect(after.line).toEqual({ fourth: 'orianna', reply: ['gragas', 'aurora'], fifth: null })
    expect(setInPool(chosen, 'us', 'top', 'ornn', false).line.fifth?.champion).toBe('renekton')
  })
  it('refuses a last pick that isn’t legal', () => {
    expect(takeFifth(game5(), 'gragas', { top: 'gragas', jungle: 'skarner', mid: 'orianna', bot: 'missfortune', support: 'leona' }).line.fifth).toBeNull()
  })
  it('undo and redo restore the exact plan, in order', () => {
    const edits: Action[] = [
      { type: 'edit', label: 'a', change: (p) => setInPool(p, 'us', 'mid', 'gragas', false) },
      { type: 'edit', label: 'b', change: (p) => setMatchup(p, matchup, 'prepared') },
      { type: 'edit', label: 'c', change: (p) => takeFourth(p, 'ornn') },
    ]
    const end = run(start, ...edits)
    const back = run(end, { type: 'undo' }, { type: 'undo' }, { type: 'undo' })
    expect(plan(back)).toEqual(game5())
    expect(plan(run(back, { type: 'redo' }, { type: 'redo' }, { type: 'redo' }))).toEqual(plan(end))
    expect(run(start, { type: 'undo' })).toBe(start)
  })
  it('typing a name is one step to undo', () => {
    const typed = ['L', 'Lu', 'Lum'].reduce((state, title) => reduce(state, { type: 'edit', label: 'rename the plan', change: (p) => ({ ...p, title }) }), start)
    expect(plan(reduce(typed, { type: 'undo' })).title).toBe(game5().title)
  })
  it('an edit that changes nothing adds nothing to undo', () => {
    expect(workspace(run(start, { type: 'edit', label: 'x', change: (p) => setInPool(p, 'us', 'mid', 'gragas', true) }))!.past).toHaveLength(0)
  })
})

describe('trying, drilling and recording are three separate things', () => {
  const start = run(emptyState, { type: 'open-example' }, { type: 'edit', label: 's', change: (p) => toggleShortlist(p, matchup, true), view: { preview: matchup } })
  it('a preview and a drill leave the records alone', () => {
    const drilled = run(start, { type: 'edit', label: 'd', change: (p) => toggleDrill(p, matchup, true) })
    expect(plan(drilled).matchups).toEqual(game5().matchups)
    expect(plan(drilled).drills).toHaveLength(1)
    expect(drilled.view.preview).toEqual(matchup)
  })
  it('recording it as practised ends the preview', () => {
    expect(run(start, { type: 'edit', label: 'r', change: (p) => setMatchup(p, matchup, 'prepared') }).view.preview).toBeNull()
  })
  it('taking it off the shortlist ends the preview', () => {
    expect(run(start, { type: 'edit', label: 'r', change: (p) => toggleShortlist(p, matchup, false) }).view.preview).toBeNull()
  })
})

describe('late answers', () => {
  const request = { problem: toProblem(game5()), fourth: 'orianna', shortlist: [], preview: null }
  const finish = (r: AnalysisRequest) => {
    const job = runAnalysis(r)
    let step = job.next()
    while (!step.done) step = job.next()
    return step.value
  }
  it('an answer to an older question is thrown away, whatever order answers arrive in', () => {
    const sent: AnalysisRequest[] = []
    const port: Port = { postMessage: (r) => void sent.push(r), onmessage: null }
    const shown: unknown[] = []
    const client = new AnalysisClient(port, (a) => shown.push(a))
    client.ask(request)
    client.ask({ ...request, fourth: 'gragas' })
    const answer = (r: AnalysisRequest) => port.onmessage!({ data: { revision: r.revision, analysis: finish(r), milliseconds: 0 } } as never)
    answer(sent[1]!)
    answer(sent[0]!)
    expect(shown.slice(0, 2)).toEqual([null, null])
    expect(shown).toHaveLength(3)
    expect((shown[2] as { recorded: { current: { fourth: string } } }).recorded.current.fourth).toBe('gragas')
    client.cancel()
    answer(sent[1]!)
    expect(shown).toHaveLength(4)
    expect(shown[3]).toBeNull()
  })
  it('the preview is a second layer beside the recorded one', () => {
    const analysis = finish({ ...request, revision: 1, preview: matchup, shortlist: [matchup] })
    expect(analysis.recorded.current!.covered).toBe(5)
    expect(analysis.previewed!.current!.covered).toBe(6)
    expect(analysis.practice[0]).toMatchObject({ covered: 6, total: 6 })
  })
})
