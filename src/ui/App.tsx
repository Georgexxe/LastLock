import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AnalysisClient, pagePort, type Port } from '../analysis/client'
import type { Analysis } from '../analysis/protocol'
import { emptyState, needsFourth, reduce, workspace, type Action, type AppState, type Screen } from '../app/state'
import { loadPlan, savePlan } from '../app/storage'
import { emptyPlan } from '../domain/plan'
import { toProblem } from '../domain/problem'
import type { Plan } from '../domain/types'
import { errorsIn, validatePlan } from '../domain/validate'
import { changeScreen } from '../motion/motion'
import { Button, Dialog, Mark } from './bits'
import { Editor } from './editor/Editor'
import { Guide } from './Guide'
import { OpenFile } from './OpenFile'
import { PracticeSheet } from './PracticeSheet'
import { Rehearse } from './Rehearse'
import { FirstPick, RunThrough } from './RunThrough'
import { Scout, type MatchFiles } from './Scout'
import { Start } from './Start'

type Window = 'guide' | 'open' | 'new' | 'actions' | null

const HASH: Record<Screen, string> = { start: '', scout: '#scouting', edit: '#plan', run: '#run-through', rehearse: '#rehearsal', sheet: '#practice-sheet' }

function initialState(): AppState {
  const own = loadPlan()
  return own ? { ...emptyState, own: { plan: own, past: [], future: [] } } : emptyState
}

export function App() {
  const [state, dispatchNow] = useReducer(reduce, undefined, initialState)
  const [open, setOpen] = useState<Window>(null)
  const [message, setMessage] = useState('')
  const [matches, setMatches] = useState<{ source: MatchFiles | null; joins: boolean }>({ source: null, joins: false })
  const analysis = useAnalysis(state)
  const work = workspace(state)
  const latest = useRef(state)
  latest.current = state

  /** Moving to another screen carries the plates across. Everything else applies at once. */
  const dispatch = useCallback((action: Action) => {
    const next = reduce(latest.current, action)
    if (next.screen === latest.current.screen) dispatchNow(action)
    else {
      changeScreen(() => flushSync(() => dispatchNow(action)))
      window.scrollTo(0, 0)
      const hash = HASH[next.screen]
      if (window.location.hash !== hash) window.history.pushState({ screen: next.screen }, '', hash || window.location.pathname + window.location.search)
    }
  }, [])

  useEffect(() => {
    if (window.location.hash) window.history.replaceState({ screen: 'start' }, '', window.location.pathname + window.location.search)
    const onPop = (event: PopStateEvent) => {
      const wanted = ((event.state as { screen?: Screen } | null)?.screen ?? 'start') as Screen
      const ready = wanted === 'start' || wanted === 'scout' || workspace(latest.current) !== null
      dispatchNow({ type: 'go', screen: ready ? wanted : 'start' })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const [saveError, setSaveError] = useState(false)
  useEffect(() => {
    if (state.own) setSaveError(!savePlan(state.own.plan))
  }, [state.own?.plan])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(input|textarea|select)$/i.test(event.target.tagName) && (event.target as HTMLInputElement).type !== 'checkbox' && (event.target as HTMLInputElement).type !== 'radio'
      if (typing || document.querySelector('dialog[open]')) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        dispatch({ type: event.shiftKey ? 'redo' : 'undo' })
      } else if (event.key === '?') setOpen('guide')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch])

  const startNew = (kind: Plan['kind']) => {
    setOpen(null)
    dispatch({ type: 'open-own', plan: emptyPlan(kind), screen: 'edit' })
  }
  const issues = useMemo(() => (work ? validatePlan(work.plan) : []), [work?.plan])
  const errors = errorsIn(issues)
  const saved = state.own?.plan
  const plan = work?.plan
  const undo = work?.past.at(-1)
  const redo = work?.future.at(-1)
  const screen: Screen = state.screen === 'scout' ? 'scout' : !work ? 'start' : state.screen !== 'start' && errors.length ? 'edit' : state.screen === 'run' && !state.view.run && !needsFourth(work.plan) ? 'rehearse' : state.screen

  const canManage = work && !['start', 'run', 'scout'].includes(screen)
  const runAction = (action: Action) => {
    setOpen(null)
    dispatch(action)
  }
  const more = canManage && (
    <>
      {screen === 'rehearse' && plan?.line.fourth && plan.lanesChecked.length > 0 && (
        <Button tone="text" onClick={() => runAction(state.view.run && !state.view.run.done ? { type: 'go', screen: 'run' } : { type: 'run' })}>
          {state.view.run && !state.view.run.done ? 'Resume practice' : 'Start practice'}
        </Button>
      )}
      {redo && <Button tone="text" title={`Redo: ${redo.label}`} shortcut="Control+Shift+Z" onClick={() => runAction({ type: 'redo' })}>Redo</Button>}
      {screen !== 'edit' && <Button tone="text" onClick={() => runAction({ type: 'reset' })} disabled={!undo}>Start over</Button>}
      <Button tone="text" shortcut="?" onClick={() => setOpen('guide')}>How it works</Button>
    </>
  )

  return (
    <div className="app" data-screen={screen} data-private={(screen === 'scout' || (screen !== 'start' && state.active === 'temporary')) || undefined}>
      <header className="bar">
        <button type="button" className="home" onClick={() => dispatch({ type: 'go', screen: 'start' })} aria-label="LastLock, start screen">
          <Mark />
          <span>LastLock</span>
        </button>
        {screen === 'scout' && <p className="bar-title">Scouting</p>}
        {work && screen !== 'start' && screen !== 'scout' && (
          <p className="bar-title">
            {state.active === 'example' ? 'Game 5 sample' : work.plan.title || 'Untitled rehearsal'}
          </p>
        )}
        <nav className="bar-actions" aria-label="Plan">
          {work && screen === 'run' && (
            <Button tone="text" onClick={() => dispatch({ type: 'go', screen: 'rehearse' })}>Explore draft</Button>
          )}
          {canManage && (
            <>
              <Button tone="text" disabled={!undo} title={undo ? `Undo: ${undo.label}` : undefined} shortcut="Control+Z" onClick={() => dispatch({ type: 'undo' })}>
                Undo
              </Button>
              {screen !== 'edit' && <Button tone="text" onClick={() => dispatch({ type: 'go', screen: 'edit' })}>Edit plan</Button>}
              {screen === 'rehearse' && <Button tone="text" onClick={() => dispatch({ type: 'go', screen: 'sheet' })}>Practice sheet</Button>}
              {screen !== 'rehearse' && errors.length === 0 && (
                <Button tone="text" onClick={() => dispatch({ type: 'go', screen: 'rehearse' })}>{screen === 'edit' ? 'Look through the draft' : 'Back to the board'}</Button>
              )}
            </>
          )}
          {canManage ? <>
            <span className="wide-actions">{more}</span>
            <Button className="more-actions" tone="text" aria-haspopup="dialog" onClick={() => setOpen('actions')}>More</Button>
          </> : <Button tone="text" className="help" shortcut="?" onClick={() => setOpen('guide')}><svg viewBox="0 0 24 24" className="glyph" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4 2.83Q12 12.25 12 14m0 2v1.75"/></svg>How it works</Button>}
        </nav>
      </header>

      {saveError && <p role="alert" className="save-strip">This browser couldn’t save your draft. Open Files in the editor to download a copy.</p>}
      {state.active === 'temporary' && screen !== 'start' && screen !== 'scout' && (
        <div className="save-strip">
          <span>Temporary draft. Closing this tab ends the session.</span>
          {saved && <Button tone="text" onClick={() => dispatch({ type: 'resume' })}>Return to saved draft</Button>}
        </div>
      )}

      {screen === 'scout' && (
        <Scout
          key={matches.source ? 'loaded' : 'empty'}
          source={matches.source}
          onSource={(source) => setMatches((now) => ({ ...now, source }))}
          into={matches.joins ? (work?.plan ?? null) : null}
          replacing={saved && hasWork(saved) ? saved.title || 'your saved plan' : null}
          onDone={(next) => {
            setMatches({ source: null, joins: false })
            if (matches.joins && work && next.source.kind !== 'licensed-local') {
              dispatch({ type: 'edit', label: 'add champions from match files', change: () => next, view: { lineup: null } })
              dispatch({ type: 'go', screen: 'edit' })
            } else dispatch({ type: 'open-own', plan: next, screen: 'edit' })
          }}
        />
      )}
      {screen === 'start' && (
        <Start
          saved={saved ? saved.title : null}
          onNew={() => setOpen('new')}
          onExample={() => dispatch({ type: 'open-example' })}
          onOpen={() => setOpen('open')}
          onScout={() => {
            setMatches({ source: null, joins: false })
            dispatch({ type: 'go', screen: 'scout' })
          }}
          onResume={() => dispatch({ type: 'resume' })}
        />
      )}
      {work && screen === 'run' && !state.view.run && <FirstPick plan={work.plan} view={state.view} dispatch={dispatch} />}
      {work && screen === 'run' && state.view.run && <RunThrough plan={work.plan} view={state.view} run={state.view.run} dispatch={dispatch} announce={setMessage} />}
      {work && screen === 'rehearse' && <Rehearse plan={work.plan} view={state.view} analysis={analysis} dispatch={dispatch} announce={setMessage} />}
      {work && screen === 'edit' && <Editor plan={work.plan} issues={issues} dispatch={dispatch} example={state.active === 'example'} onOpenFile={() => setOpen('open')} />}
      {work && screen === 'sheet' && <PracticeSheet plan={work.plan} dispatch={dispatch} />}

      {screen === 'start' && <footer className="legal">
        LastLock isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in
        producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks
        of Riot Games, Inc.
      </footer>}

      {open === 'actions' && (
        <Dialog title="Plan options" onClose={() => setOpen(null)}>
          <div className="plan-options">{more}</div>
        </Dialog>
      )}
      {open === 'guide' && <Guide onClose={() => setOpen(null)} />}
      {open === 'open' && (
        <OpenFile
          current={screen === 'start' ? null : (work?.plan ?? null)}
          replacing={saved && hasWork(saved) ? saved.title || 'your saved plan' : null}
          onClose={() => setOpen(null)}
          onHistory={(files) => {
            setOpen(null)
            setMatches({ source: { files, madeUp: false }, joins: screen !== 'start' })
            dispatch({ type: 'go', screen: 'scout' })
          }}
          onOpenPlan={(plan) => {
            setOpen(null)
            dispatch({ type: 'open-own', plan, screen: errorsIn(validatePlan(plan)).length ? 'edit' : 'rehearse' })
          }}
          onUpdate={(plan, label) => {
            setOpen(null)
            dispatch({ type: 'edit', label, change: () => plan, view: { lineup: null } })
          }}
        />
      )}
      {open === 'new' && (
        <Dialog title="Build a draft" onClose={() => setOpen(null)}>
          <div className="new-choice">
            {saved && hasWork(saved) && (
              <p className="warning">This replaces “{saved.title || 'your untitled plan'}”. Save it as a file first if you want to keep it.</p>
            )}
            <div>
              <Button tone="solid" onClick={() => startNew('quick')} autoFocus>Practise the last pick</Button>
              <p>Start with two players on each team. Add the champions they can play, then test your final choice.</p>
            </div>
            <div>
              <Button tone="line" onClick={() => startNew('series')}>Plan a full series</Button>
              <p>Enter earlier games, bans and picks. LastLock shows which champions are still available for the next game.</p>
            </div>
          </div>
        </Dialog>
      )}
      <div className="visually-hidden" role="status" aria-live="polite">
        {message}
      </div>
    </div>
  )
}

const hasWork = (plan: Plan): boolean =>
  plan.title !== '' || plan.matchups.length > 0 || plan.games.length > 0 ||
  (['us', 'them'] as const).some((team) => plan.picks[team].length > 0 || Object.values(plan.teams[team].players).some((player) => player.pool.length > 0))

function useAnalysis(state: AppState): Analysis | null {
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const client = useRef<AnalysisClient | null>(null)
  const plan = workspace(state)?.plan
  const preview = state.view.preview
  useEffect(() => {
    let worker: Worker | null = null
    let port: Port
    try {
      worker = new Worker(new URL('../analysis/worker.ts', import.meta.url), { type: 'module' })
      port = worker as unknown as Port
    } catch {
      port = pagePort()
    }
    client.current = new AnalysisClient(port, setAnalysis)
    return () => worker?.terminate()
  }, [])
  const problem = useMemo(() => (plan && errorsIn(validatePlan(plan)).length === 0 ? toProblem(plan) : null), [
    plan?.teams, plan?.matchups, plan?.lanesChecked, plan?.picks, plan?.bans, plan?.games, plan?.champions, plan?.openRoles, plan?.kind, plan?.firstPick, plan?.bestOf,
  ])
  const fourth = plan?.line.fourth ?? null
  const shortlist = state.view.drillFocus?.choices ?? plan?.shortlist
  useEffect(() => {
    if (problem) client.current?.ask({ problem, fourth, shortlist: shortlist ?? [], preview })
    else client.current?.cancel()
  }, [problem, fourth, shortlist, preview])
  return analysis
}
