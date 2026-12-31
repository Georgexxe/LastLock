import { useState } from 'react'
import { findRecord, setMatchup, takeFourth, toggleShortlist } from '../../app/edits'
import { capital, fullLineup, lane, matchupWords, plural, verdictHeadline } from '../../app/language'
import { STATUS_WORDS } from '../../data/importFile'
import { playerName } from '../../domain/plan'
import { MATCHUP_STATUSES, matchupKey, ROLES, type ChampionId, type Matchup } from '../../domain/types'
import type { OurAnswer } from '../../engine/types'
import { Button } from '../bits'
import { OptionsTable } from '../OptionsTable'
import { laneKey } from '../Rehearse'
import type { NotesProps } from './Notes'

/** Our options as rows, their possible lineups as columns. The same rows are the choice, the evidence and the editor. */
export function PairTab({ data, view, analysis, dispatch, choose }: NotesProps) {
  const { plan, names, result, recorded, answer, lineupIndex, blocked } = data
  if (blocked) {
    return (
      <div className="stack">
        <h2>There’s nothing to rehearse from here.</h2>
        <p>Go back to an earlier fourth pick, choose another one, or undo the change to the player’s champions.</p>
        <Button tone="solid" onClick={() => dispatch({ type: 'view', view: { tab: 'fourth' } })}>
          Compare fourth picks
        </Button>
      </div>
    )
  }
  if (!plan.line.fourth) {
    return (
      <div className="stack">
        <h2>Start with our fourth pick.</h2>
        <p>LastLock then works out every pair they could answer with.</p>
        <Button tone="solid" onClick={() => dispatch({ type: 'view', view: { tab: 'fourth' } })}>
          Choose our fourth pick
        </Button>
      </div>
    )
  }
  if (!result) return <PairChoice data={data} analysis={analysis} view={view} dispatch={dispatch} choose={choose} />
  if (result.answers.length === 0 || result.lineups.length === 0) {
    return (
      <div className="stack">
        <h2>{verdictHeadline(result, names)}</h2>
        {result.lineups.length === 0 && <p>Nobody you expect on their team can play this pair together. Add it to their players, or test it by availability alone.</p>}
        {result.verdict === 'no-finish' && <p>Those were the only champions left that could complete our lineup.</p>}
        <Button onClick={() => dispatch({ type: 'view', view: { tab: result.lineups.length === 0 ? 'players' : 'fourth' } })}>
          {result.lineups.length === 0 ? 'Edit their players' : 'Compare fourth picks'}
        </Button>
      </div>
    )
  }

  const open = view.notesOpen
  const checked = plan.lanesChecked.length > 0
  const landing = new Set(result.answers.map((a) => ROLES.find((role) => a.assignments[0]![role] === a.fifth)!))

  return (
    <div className="stack">
      {open && checked ? (
        <h2 className="answer" key={result.verdict} data-verdict={result.verdict}>
          {view.preview && result.verdict !== recorded?.verdict && result.verdict === 'covered'
            ? `${names.of(result.witnessFifth!)} would cover every lineup they can show.`
            : verdictHeadline(result, names)}
        </h2>
      ) : (
        <h2>{landing.size === 1 ? `Our options for ${lane([...landing][0]!)}` : 'Our options for the last pick'}</h2>
      )}
      {!answer && !open && <p className="choice-context">{result.lineups.length > 1
        ? 'Select a champion to see how your team would handle each possible opponent. Use Swap their lanes to compare.'
        : 'Select a champion to check your team’s practice notes for this matchup.'}</p>}
      <OptionsTable plan={plan} names={names} result={result} answer={answer} lineupIndex={lineupIndex} open={open} trial={view.preview} onChoose={choose} onLineup={(lineup) => dispatch({ type: 'view', view: { lineup } })} />
      {!checked && <p className="quiet">No lane is being checked, so this only shows which champions are left. Choose lanes in the plan to compare matchups.</p>}
      {!open && checked && (
        <div className="row">
          <Button tone="text" onClick={() => dispatch({ type: 'view', view: { notesOpen: true } })}>Check our practice notes</Button>
          <BothLineups data={data} />
        </div>
      )}
      {open && answer && <Next data={data} view={view} analysis={analysis} dispatch={dispatch} choose={choose} />}
      {open && checked && answer && <Evidence data={data} view={view} answer={answer} dispatch={dispatch} />}
    </div>
  )
}

/** Both of their lineups in words, for a coach who wants to see them before choosing. */
function BothLineups({ data }: { data: NotesProps['data'] }) {
  const { result, names } = data
  if (!result || result.assignmentCount < 2) return null
  const pair = result.pair
  return (
    <details className="plain">
      <summary>Show {result.assignmentCount === 2 ? 'both lineups' : `all ${result.assignmentCount} lineups`}</summary>
      <ul>
        {result.lineups.flatMap((entry) =>
          entry.assignments.map((assignment, index) => (
            <li key={`${laneKey(entry.lanes)}-${index}`}>
              {fullLineup(assignment, names, ROLES.filter((role) => pair.includes(assignment[role]) || role in entry.lanes))}
            </li>
          )),
        )}
      </ul>
    </details>
  )
}

/** The matchup on the board, with the player's own words and the control that changes it. */
function Evidence({ data, view, answer, dispatch }: { data: NotesProps['data']; view: NotesProps['view']; answer: OurAnswer; dispatch: NotesProps['dispatch'] }) {
  const { plan, names, result, lineupIndex, lineup } = data
  if (!lineup || !result) return null
  const matchups: Matchup[] = plan.lanesChecked.map((role) => ({ role, ours: answer.lanes[role]!, theirs: lineup.lanes[role]! }))
  const lineups = result.lineups[lineupIndex]!.assignments.length
  return (
    <div className="evidence-detail">
      {matchups.map((matchup) => (
        <MatchupEditor key={matchupKey(matchup)} matchup={matchup} data={data} view={view} dispatch={dispatch} />
      ))}
      <details className="plain">
        <summary>Show both full teams</summary>
        <p>Ours: {fullLineup(plan.line.fifth!.assignment, names) || 'three settled picks'}.</p>
        <p>Theirs: {fullLineup(lineup.assignments[0]!, names) || 'three settled picks'}.</p>
        {lineups > 1 && <p>{capital(plural(lineups, 'arrangement'))} of their team look the same in the lanes you’re checking.</p>}
        {answer.assignments.length > 1 && (
          <>
            <p>Other ways to place our team with the same matchups:</p>
            <ul>
              {answer.assignments.map((assignment, index) => (
                <li key={index}>
                  <Button
                    tone="text"
                    onClick={() => dispatch({ type: 'edit', label: 'move our players', change: (p) => ({ ...p, line: { ...p.line, fifth: { champion: answer.fifth, assignment } } }) })}
                  >
                    {fullLineup(assignment, names)}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
    </div>
  )
}

export function MatchupEditor({ matchup, data, view, dispatch }: { matchup: Matchup; data: NotesProps['data']; view: NotesProps['view']; dispatch: NotesProps['dispatch'] }) {
  const { plan, names } = data
  const record = findRecord(plan, matchup)
  const status = record?.status ?? 'unknown'
  const player = playerName(plan, 'us', matchup.role)
  const title = matchupWords(matchup, names)
  const key = matchupKey(matchup)
  const trying = view.preview !== null && matchupKey(view.preview) === key
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <fieldset className="matchup">
      <legend>
        {title}, {lane(matchup.role)} <span>{plan.teams.us.players[matchup.role].name}</span>
      </legend>
      <div className="choice" role="radiogroup" aria-label={`${title}: how ready is ${player}?`}>
        {MATCHUP_STATUSES.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name={`status-${key}`}
              checked={status === option}
              onChange={() =>
                dispatch({ type: 'edit', label: `mark ${title} ${STATUS_WORDS[option].toLowerCase()}`, change: (p) => setMatchup(p, matchup, option) })
              }
            />
            <span>{STATUS_WORDS[option]}</span>
          </label>
        ))}
      </div>
      <label className="note">
        <span className="visually-hidden">Note about {title}</span>
        <input
          className="input input-quiet"
          type="text"
          maxLength={300}
          placeholder="Add a note about this matchup"
          value={draft ?? record?.note ?? ''}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          onBlur={() => {
            if (draft !== null && draft.trim() !== (record?.note ?? '')) {
              dispatch({ type: 'edit', label: 'change a note', change: (p) => setMatchup(p, matchup, status, draft.trim()) })
            }
            setDraft(null)
          }}
        />
      </label>
      {status !== 'prepared' && !trying && (
        <Button
          tone="text"
          onClick={() =>
            dispatch({ type: 'edit', label: `look at practising ${title}`, change: (p) => toggleShortlist(p, matchup, true), view: { preview: matchup } })
          }
        >
          What if {player} practised this?
        </Button>
      )}
    </fieldset>
  )
}

/** One suggested step, worked out from the current plan. */
function Next({ data, analysis, dispatch }: NotesProps) {
  const { plan, names, result } = data
  if (!result || !analysis) return null
  const failing = result.verdict !== 'covered' && result.verdict !== 'check'
  if (!failing) return null
  const others = analysis.recorded.fourths.filter((entry) => entry.fourth !== plan.line.fourth)
  const holds = others.find((entry) => entry.coversAll)
  const allGap = analysis.recorded.fourths.length > 0 && analysis.recorded.fourths.every((entry) => entry.pairs.length > 0 && entry.certainGap)
  return (
    <div className="next">
      {holds ? (
        <>
          <Button tone="solid" onClick={() => dispatch(tryFourth(holds.fourth, names.of(holds.fourth)))}>
            Try {names.of(holds.fourth)} fourth
          </Button>
          <p>
            {holds.pairs.length === 1 ? 'Their one remaining pair would have' : `All ${holds.pairs.length} of their pairs would each have`} a prepared answer.
          </p>
        </>
      ) : (
        <>
          <Button tone="solid" onClick={() => dispatch({ type: 'view', view: { tab: 'practice' } })}>
            Find what to practise
          </Button>
          {allGap && <p>Every fourth pick leaves a gap.</p>}
        </>
      )}
    </div>
  )
}

export const tryFourth = (fourth: ChampionId, label: string) =>
  ({
    type: 'edit',
    label: `take ${label} fourth`,
    change: (p: NotesProps['data']['plan']) => takeFourth(p, fourth),
    view: { tab: 'pair', lineup: null, preview: null, notesOpen: false },
  }) as const

/** Their pairs after our fourth pick, shown when no reply is on the board. */
function PairChoice(props: NotesProps) {
  const { data, analysis } = props
  const current = analysis?.recorded.current
  if (!current) return <div className="stack" />
  if (current.finishesBefore.length === 0 || current.pairs.length === 0) {
    return (
      <div className="stack">
        <h2>{current.pairs.length === 0 ? 'No pair fits their players yet.' : 'This fourth pick can’t be finished.'}</h2>
        <p>{current.pairs.length === 0 ? 'Add the champions you expect from each of their players.' : `Another fourth pick leaves ${data.names.of(current.fourth)} for later.`}</p>
        <Button tone="solid" onClick={() => props.dispatch({ type: 'view', view: { tab: current.pairs.length === 0 ? 'players' : 'fourth' } })}>
          {current.pairs.length === 0 ? 'Edit their players' : 'Compare fourth picks'}
        </Button>
      </div>
    )
  }
  return <PairList {...props} result={current} heading={`Which pair do they take?`} />
}

import { PairList } from './PairsTab'
