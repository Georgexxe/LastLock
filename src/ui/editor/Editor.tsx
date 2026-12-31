import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Action } from '../../app/state'
import { capital, lane, plural } from '../../app/language'
import { checkableRoles, laneMatchups, nextStep, sameSpot, type Spot } from '../../app/steps'
import { matchupsCsv, poolsCsv, STATUS_WORDS } from '../../data/importFile'
import { writePlan } from '../../data/parsePlan'
import { joinWords, Names } from '../../domain/names'
import { gameNumber, playerName, ROLE_LABELS, teamName } from '../../domain/plan'
import { usedEarlier } from '../../domain/problem'
import { matchupKey, ROLES, type Matchup, type Plan, type Role, type TeamId } from '../../domain/types'
import { errorsIn, type Issue } from '../../domain/validate'
import { stillness } from '../../motion/motion'
import { Button } from '../bits'
import { saveFile } from '../files'
import { MoreBelow, useMoreBelow } from '../notes/Notes'
import { isStacked } from '../Rehearse'
import { DraftSection } from './DraftSection'
import { HistorySection } from './HistorySection'
import { LanePanel } from './LanePanel'
import { OpenPanel, PlayerPanel } from './PlayerPanel'
import { SeriesSection } from './SeriesSection'

export interface EditorProps {
  plan: Plan
  issues: Issue[]
  edit: (label: string, change: (plan: Plan) => Plan) => void
}

interface Props {
  plan: Plan
  issues: Issue[]
  dispatch: (action: Action) => void
  example: boolean
  onOpenFile: () => void
}

/**
 * The plan, built on the same board it is rehearsed on. Every plate and every joint is a place to fill in, and the paper
 * holds the controls for whichever one is open.
 */
export function Editor({ plan, issues, dispatch, example, onOpenFile }: Props) {
  const edit: EditorProps['edit'] = (label, change) => dispatch({ type: 'edit', label, change })
  const errors = errorsIn(issues)
  const step = useMemo(() => nextStep(plan, issues), [plan, issues])
  const [spot, setSpot] = useState<Spot>(() => step.spot ?? { on: 'slot', team: 'us', role: rolesShown(plan)[0]! })
  const [asked, setAsked] = useState(false)
  const [focus, setFocus] = useState<Matchup | null>(null)
  const names = useMemo(() => new Names(plan.champions), [plan.champions])
  const paper = useRef<HTMLElement>(null)
  const more = useMoreBelow(paper)
  const titleId = useId()
  const props = { plan, issues: asked ? issues : issues.filter((issue) => issue.level !== 'todo'), edit }
  const roles = rolesShown(plan)

  // Removing the last game, or changing the open roles, can take away the place that was open.
  const current: Spot = (spot.on === 'history' && plan.games.length === 0) || ((spot.on === 'slot' || spot.on === 'lane') && !roles.includes(spot.role)) ? (step.spot ?? { on: plan.kind === 'quick' ? 'open' : 'series' }) : spot
  const shown = current.on === 'lane' ? laneFocus(plan, current.role, focus) : null

  const opened = useRef(false)
  const go = (next: Spot) => {
    opened.current = true
    setSpot(next)
    paper.current?.scrollTo({ top: 0 })
  }
  // Opening a place puts the cursor where the typing happens. A phone keyboard would cover the board, so only with a mouse.
  useEffect(() => {
    if (!opened.current) return
    opened.current = false
    if (isStacked()) paper.current?.scrollIntoView({ behavior: stillness() ? 'auto' : 'smooth', block: 'start' })
    if (!window.matchMedia('(pointer: fine)').matches) return
    const field = paper.current?.querySelector<HTMLElement>('.issues')?.closest('[data-field]')?.querySelector<HTMLElement>('input') ?? paper.current?.querySelector<HTMLElement>('[role=combobox], .grid td button, input')
    field?.focus({ preventScroll: true })
  }, [spot])

  const follow = () => {
    const { check } = step
    if (check) edit('change the lanes to check', (p) => ({ ...p, lanesChecked: ROLES.filter((role) => role === check || p.lanesChecked.includes(role)) }))
    if (step.spot) go(step.spot)
  }
  const start = () => {
    // Without a lane to check, a run-through could only say who is free. Offer the lane once, then take the coach's word.
    if (errors.length === 0 && step.check && !asked) {
      setAsked(true)
      follow()
    } else if (errors.length === 0) dispatch({ type: 'run' })
    else {
      setAsked(true)
      if (step.spot) go(step.spot)
    }
  }
  const open = (next: Spot) => ({ 'aria-pressed': sameSpot(current, next), onClick: () => go(next) })
  const gone = plan.kind === 'series' ? usedEarlier(plan).size : 0

  return (
    <main className="rehearse build">
      <section className="board" aria-label="The draft board">
        <div className="build-title">
          <label htmlFor={titleId} className="visually-hidden">Name of this rehearsal</label>
          <input id={titleId} className="title-input" type="text" maxLength={120} placeholder="Name this rehearsal" value={plan.title} onChange={(event) => edit('rename the plan', (p) => ({ ...p, title: event.target.value }))} />
        </div>
        <ul className="order" aria-label="The rest of the draft">
          {plan.kind === 'series' ? (
            <>
              <li><OrderButton title="The series" value={`Game ${gameNumber(plan)} of ${plan.bestOf}`} {...open({ on: 'series' })} /></li>
              {plan.games.length > 0 && <li><OrderButton title="Earlier games" value={`${gone} gone`} {...open({ on: 'history' })} /></li>}
              <li><OrderButton title="This game so far" value={`${plan.bans.us.length + plan.bans.them.length} bans, ${plan.picks.us.length + plan.picks.them.length} picks`} {...open({ on: 'draft' })} /></li>
            </>
          ) : (
            <li><OrderButton title="Roles still open" value={openWords(plan)} {...open({ on: 'open' })} /></li>
          )}
          <li><OrderButton title="Files" value={plan.source.kind === 'licensed-local' ? 'Not saved' : 'Save or add'} {...open({ on: 'files' })} /></li>
        </ul>
        <div className="headline">
          <h1 key={step.question}>{step.question.split(/(?<=[.?]) (?=[A-Z])/).map((sentence) => <span key={sentence}>{sentence} </span>)}</h1>
          {step.spot && !sameSpot(step.spot, current) && (
            <div className="headline-side">
              <Button tone="line" onClick={follow}>{step.label}</Button>
            </div>
          )}
        </div>
        <div className="field-area lane-scale build-lanes" data-lanes={roles.length}>
          {roles.map((role) => (
            <BuildLane key={role} plan={plan} names={names} role={role} shown={shown?.role === role ? shown : null} current={current} onOpen={go} />
          ))}
          <div className="build-foot">
            <Button tone="solid" onClick={start}>Start rehearsing</Button>
            <p role="status">{errors.length > 0 ? `${capital(plural(errors.length, 'step'))} left before practice` : 'Your draft is ready'}</p>
          </div>
        </div>
        {example && <p className="context">You’re editing the practice example. Your own plan is kept separately.</p>}
      </section>

      <section className="notes editor-sheet" aria-label="Fill in the board" ref={paper}>
        <div className="panel" key={JSON.stringify(current)}>
          {current.on === 'slot' && <PlayerPanel {...props} team={current.team} role={current.role} names={names} />}
          {current.on === 'lane' && <LanePanel {...props} role={current.role} names={names} shown={shown} onShow={setFocus} />}
          {current.on === 'open' && <OpenPanel {...props} />}
          {current.on === 'series' && <Panel title="The series" help="Which game this is, and who picks last."><SeriesSection {...props} /></Panel>}
          {current.on === 'history' && (
            <Panel title="Earlier games" help="Every champion picked in these games is gone for both teams. Paste five names at once if you have them."><HistorySection {...props} /></Panel>
          )}
          {current.on === 'draft' && <Panel title="This game so far" help="Five bans and three picks for each team."><DraftSection {...props} /></Panel>}
          {current.on === 'files' && <Files plan={plan} onOpenFile={onOpenFile} />}
          {step.spot && !sameSpot(step.spot, current) && current.on !== 'files' && (
            <p className="onward-step">
              <Button tone="solid" onClick={follow}>Next: {step.label}</Button>
            </p>
          )}
        </div>
        {more && <MoreBelow paper={paper} />}
      </section>
    </main>
  )
}

const rolesShown = (plan: Plan): Role[] =>
  plan.kind === 'quick' && plan.openRoles.us.length + plan.openRoles.them.length > 0
    ? ROLES.filter((role) => plan.openRoles.us.includes(role) || plan.openRoles.them.includes(role))
    : [...ROLES]

const openWords = (plan: Plan): string => {
  const words = (team: TeamId) => capital(joinWords(ROLES.filter((role) => plan.openRoles[team].includes(role)).map(lane)) || 'none')
  return words('us') === words('them') ? words('us') : `${words('us')}, theirs ${words('them').toLowerCase()}`
}

/** The matchup to draw in a lane: the one last touched there, or the first that nobody has marked. */
function laneFocus(plan: Plan, role: Role, focus: Matchup | null): Matchup | null {
  const cells = laneMatchups(plan, role)
  const same = focus && cells.find((cell) => matchupKey(cell) === matchupKey(focus))
  return same ?? cells.find((cell) => cell.status === 'unknown') ?? cells[0] ?? null
}

function OrderButton({ title, value, ...rest }: { title: string; value: string; 'aria-pressed': boolean; onClick: () => void }) {
  return (
    <button type="button" {...rest}>
      <small>{title}</small>
      <b>{value}</b>
    </button>
  )
}

/** One lane of the board. Each plate holds everything that player could be given, and the joint says how ready we are. */
function BuildLane({ plan, names, role, shown, current, onOpen }: { plan: Plan; names: Names; role: Role; shown: Matchup | null; current: Spot; onOpen: (spot: Spot) => void }) {
  const cells = laneMatchups(plan, role)
  const checked = plan.lanesChecked.includes(role)
  const possible = checkableRoles(plan).includes(role)
  const ready = cells.filter((cell) => cell.status === 'prepared').length
  const asked = cells.filter((cell) => cell.status !== 'unknown').length
  const status = shown ? cells.find((cell) => matchupKey(cell) === matchupKey(shown))?.status : undefined
  const words = status ? STATUS_WORDS[status] : !possible ? 'Settled' : !checked ? 'Not checked' : asked === 0 ? 'Mark matchups' : `${ready} of ${cells.length} practised`
  const spot: Spot = { on: 'lane', role }
  return (
    <section className="lane build-lane" data-state={status ?? (checked ? 'marked' : 'unchecked')} aria-label={`${ROLE_LABELS[role]} lane`}>
      <span className="lane-name" aria-hidden="true">{ROLE_LABELS[role]}</span>
      <div className="track">
        <Place plan={plan} names={names} team="us" role={role} only={shown?.ours ?? null} current={current} onOpen={onOpen} />
        <button type="button" className="between" aria-pressed={sameSpot(current, spot)} aria-label={`${ROLE_LABELS[role]} matchups: ${words}`} onClick={() => onOpen(spot)}>
          <span>{words}</span>
        </button>
        <Place plan={plan} names={names} team="them" role={role} only={shown?.theirs ?? null} current={current} onOpen={onOpen} />
      </div>
    </section>
  )
}

const FIT = 3

function Place({ plan, names, team, role, only, current, onOpen }: { plan: Plan; names: Names; team: TeamId; role: Role; only: string | null; current: Spot; onOpen: (spot: Spot) => void }) {
  const open = plan.kind !== 'quick' || plan.openRoles[team].includes(role)
  const { pool, name } = plan.teams[team].players[role]
  const spot: Spot = { on: 'slot', team, role }
  const list = only ? [only] : pool
  const cut = list.length > FIT ? list.slice(0, FIT - 1) : list
  const text = cut.map((id) => names.of(id))
  const extra = list.length - cut.length
  const letters = Math.max(4, text.join('  ').length + (extra ? 5 : 0))
  const longest = Math.max(4, ...text.map((label) => label.length))
  if (!open) return <span className={`place place-${team} place-shut`}><span>Already picked</span></span>
  return (
    <button
      type="button"
      className={`place place-${team}`}
      aria-pressed={sameSpot(current, spot)}
      aria-label={`${ROLE_LABELS[role]}, ${teamName(plan, team)}: ${pool.length ? names.list(pool) : 'no champions yet'}. Edit ${playerName(plan, team, role)}`}
      onClick={() => onOpen(spot)}
    >
      <span className={`plate plate-${team}${list.length ? '' : ' plate-open'}`}>
        {name && <small>{name}</small>}
        {list.length ? (
          <span className="plate-name" data-many={text.length > 1 || undefined} style={{ '--len': letters, '--longest': longest } as CSSProperties}>
            {text.map((label, index) => <span key={label + index}>{label}</span>)}
            {extra > 0 && <i>+{extra}</i>}
          </span>
        ) : (
          <span className="plate-ask">{team === 'us' ? 'Add our champions' : 'Add theirs'}</span>
        )}
      </span>
    </button>
  )
}

function Panel({ title, help, children }: { title: string; help: string; children: ReactNode }) {
  return (
    <div className="stack">
      <h2>{title}</h2>
      <p className="quiet">{help}</p>
      {children}
    </div>
  )
}

function Files({ plan, onOpenFile }: { plan: Plan; onOpenFile: () => void }) {
  const licensed = plan.source.kind === 'licensed-local'
  const name = (plan.title || 'lastlock-plan').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lastlock-plan'
  return (
    <Panel title="Files" help={licensed ? 'This temporary draft can’t be saved, printed or exported. Closing the tab ends the session.' : 'Download a copy or update your team from a file.'}>
      {!licensed && (
        <div className="file-list">
          <Button onClick={() => saveFile(`${name}.json`, writePlan(plan), 'application/json')}>Save the whole plan</Button>
          <Button onClick={() => saveFile(`${name}-players.csv`, poolsCsv(plan), 'text/csv')}>Save players as CSV</Button>
          <Button onClick={() => saveFile(`${name}-matchups.csv`, matchupsCsv(plan), 'text/csv')}>Save matchups as CSV</Button>
        </div>
      )}
      <Button tone="text" onClick={onOpenFile}>Add players or matchups from a file</Button>
    </Panel>
  )
}

/** Messages for one field, shown next to the control they are about. */
export function FieldIssues({ issues, field }: { issues: readonly Issue[]; field: string }) {
  const found = issues.filter((issue) => issue.field === field)
  if (found.length === 0) return null
  return (
    <ul className="issues">
      {found.map((issue) => (
        <li key={issue.message} data-level={issue.level}>{issue.message}</li>
      ))}
    </ul>
  )
}

