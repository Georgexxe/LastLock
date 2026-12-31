import { useEffect, useMemo, useRef, useState } from 'react'
import { findRecord, takeFourth, toggleDrill } from '../app/edits'
import { capital, count, Count, lane, lineupWords, matchupWords, plural, verdictHeadline } from '../app/language'
import { firstWeakness, lockIn, nextPair, review, showLanes, type PairReview, type Run } from '../app/run'
import type { Action, View } from '../app/state'
import { joinWords, type Names } from '../domain/names'
import { playerName, teamName } from '../domain/plan'
import { matchupKey, pairKey, ROLES, type MatchupStatus, type Plan } from '../domain/types'
import type { OurAnswer, PairResult } from '../engine/types'
import { stillness } from '../motion/motion'
import { Joint, Button, SwapGlyph } from './bits'
import { Board } from './Board'
import { MoreBelow, useMoreBelow } from './notes/Notes'
import { homeOf, OptionsTable } from './OptionsTable'
import { Context, isStacked, isTyping, laneKey, laneViews, statement, useRehearsal } from './Rehearse'

interface Props {
  plan: Plan
  view: View
  run: Run
  dispatch: (action: Action) => void
  announce: (text: string) => void
}

/** How long the coach's pick stands alone before the other team shows its lanes. */
const HOLD = 520

const JOINT: Record<PairReview['outcome'], MatchupStatus> = { held: 'prepared', caught: 'unprepared', stuck: 'unprepared', unsure: 'unknown' }

/**
 * The rehearsal itself. LastLock takes a pair, the coach locks a pick, and only then do the lanes appear. The plan isn't
 * changed by any of it.
 */
export function RunThrough({ plan, view, run, dispatch, announce }: Props) {
  const pair = run.pairs[run.at]!
  const pick = run.picks[run.at] ?? null
  // The same board the coach looks around on, with this pair and this pick on it.
  const staged = useMemo<Plan>(() => ({ ...plan, line: { fourth: run.fourth, reply: pair, fifth: pick } }), [plan, run.fourth, pair, pick])
  const found = useRehearsal(staged, { ...view, preview: null, lineup: run.lineup })
  const { names, result, answer } = found
  const worst = answer ? Math.max(0, firstWeakness(answer)) : 0
  const lineupIndex = run.lineup === null ? worst : found.lineupIndex
  const lineup = result?.lineups[lineupIndex] ?? null
  const data = useMemo(() => ({ ...found, lineup, lineupIndex }), [found, lineup, lineupIndex])
  const reviews = useMemo(() => review(plan, run), [plan, run])
  const lanes = useMemo(() => {
    const all = laneViews(staged, { ...view, preview: null }, data)
    return run.shown ? all : all.map((entry) => ({ ...entry, theirs: null, state: 'open' as const }))
  }, [staged, view, data, run.shown])

  const origin = useRef<DOMRect | null>(null)
  const next = useRef<HTMLButtonElement>(null)
  const paper = useRef<HTMLElement>(null)
  const more = useMoreBelow(paper)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(run)
  latest.current = run
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  const set = (change: Run) => dispatch({ type: 'view', view: { run: change } })

  const [landed, setLanded] = useState<{ run: Run; answer: OurAnswer | null; index: number } | null>(null)
  const settled = landed?.run === run ? landed : null
  const onRest = () => {
    if (pick && !run.shown) {
      timer.current = setTimeout(() => latest.current === run && set(showLanes(run)), stillness() ? 0 : HOLD)
      return
    }
    setLanded({ run, answer, index: lineupIndex })
    if (run.shown && answer && lineup) {
      announce(`${lineupWords(lineup.lanes, names)}. ${outcomeWords(answer, lineupIndex, result!, data, view)}`)
    }
  }

  // The way on appears once their plates have landed. A keyboard user carries on from there, and nobody else is interrupted.
  useEffect(() => {
    if (settled && !run.done && document.activeElement === document.body) next.current?.focus({ preventScroll: true })
  }, [settled, run.done])

  const lock = (option: OurAnswer, from: DOMRect | null) => {
    origin.current = isStacked() ? null : from
    set(lockIn(run, { champion: option.fifth, assignment: option.assignments[0]! }))
    if (isStacked()) document.querySelector('.board')?.scrollIntoView({ behavior: stillness() ? 'auto' : 'smooth', block: 'start' })
  }
  const forward = () => {
    const after = nextPair(run)
    if (after.done) {
      const first = review(plan, after).findIndex((entry) => entry.outcome !== 'held')
      set({ ...after, at: Math.max(0, first) })
    } else set(after)
    paper.current?.scrollTo({ top: 0 })
  }
  const lineupCount = result?.lineups.length ?? 0
  const swap = () => {
    if (run.shown && result && lineupCount > 1) set({ ...run, lineup: laneKey(result.lineups[(lineupIndex + 1) % lineupCount]!.lanes) })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return
      if (event.key.toLowerCase() === 's') swap()
      else if (/^[1-9]$/.test(event.key) && !pick) document.querySelectorAll<HTMLButtonElement>('button.option')[Number(event.key) - 1]?.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const others = ROLES.filter((role) => !lanes.some((entry) => entry.role === role))
  const nothing = result !== null && result.answers.length === 0
  const waiting = !run.shown
  // The paper keeps quiet until their plates have landed, so it never gives the answer away early.
  const secret = !run.done && !settled && !nothing
  return (
    <main className="rehearse run">
      <section className="board" aria-label="The draft board">
        <ol className="order" aria-label="The last four picks, in order">
          <li><p><small>Our fourth</small><b>{names.of(run.fourth)}</b></p></li>
          <li><p><small>Their last two</small><b>{names.list(pair)}</b></p></li>
          <li><p><small>Our last pick</small><b>{pick ? names.of(pick.champion) : 'Open'}</b></p></li>
        </ol>
        <div className="headline">
          <Headline text={headline(run, data, view, settled)} />
        </div>
        <div className="field-area lane-scale">
          <Board
            lanes={lanes}
            names={names}
            candidate={pick?.champion ?? null}
            origin={origin}
            stamp={`${run.at}/${run.before}/${run.shown}/${lineupIndex}/${answer?.cells[lineupIndex]?.status}`}
            bench={waiting ? pair : []}
            benchWords={lineupCount > 1 ? `Which one goes ${lane(lanes.find((entry) => plan.lanesChecked.includes(entry.role))?.role ?? lanes[0]!.role)}?` : ''}
            foot={
              <div className="swap-row">
                {!run.done && (pick || nothing) && (
                  <Button tone="solid" className="onward" ref={next} onClick={forward}>
                    {run.at === run.pairs.length - 1 ? 'See what caught us' : 'Next pair'}
                  </Button>
                )}
                {lineupCount > 1 && pick && (
                  <Button tone="line" className="swap" onClick={swap} shortcut="s">
                    <SwapGlyph />
                    {lineupCount === 2 ? 'Swap their lanes' : 'Show their next lineup'}
                  </Button>
                )}
              </div>
            }
            onRest={onRest}
          />
        </div>
        <Context plan={staged} names={names} data={run.shown ? data : { ...data, lineup: null }} others={others} />
      </section>

      <section className="notes" aria-label="Run-through" ref={paper}>
        <header className="run-head">
          <p>{run.done ? `${Count(run.pairs.length)} ${run.pairs.length === 1 ? 'pair' : 'pairs'} done` : `Pair ${run.at + 1} of ${run.pairs.length}`}</p>
          <ol className="run-marks" aria-hidden="true">
            {run.pairs.map((entry, index) => {
              const seen = reviews.find((item) => item.pair === entry)
              const known = seen && (index !== run.at || settled || run.done)
              return <li key={pairKey(entry)} data-now={(index === run.at && !run.done) || undefined}>{known ? <Joint status={JOINT[seen.outcome]} /> : <span />}</li>
            })}
          </ol>
        </header>
        <div className="panel" key={run.done ? 'done' : `${run.at}-${secret || waiting ? 'lock' : 'why'}`}>
          {run.done ? (
            <Summary plan={plan} names={names} run={run} reviews={reviews} set={set} dispatch={dispatch} />
          ) : secret || (waiting && !nothing) ? (
            <Lock data={data} view={view} pick={answer} onLock={lock} onNotes={() => dispatch({ type: 'view', view: { notesOpen: true } })} />
          ) : (
            <Why data={data} review={reviews.find((entry) => entry.pair === pair) ?? null} onLineup={(key) => set({ ...run, lineup: key })} onCloser={() => dispatch(closer(run))} onPractice={() => dispatch({ type: 'closer', run, practice: true })} />
          )}
        </div>
        {more && <MoreBelow paper={paper} />}
      </section>
    </main>
  )
}

/** A run-through on a new plan starts one step earlier, with our own fourth pick. */
export function FirstPick({ plan, view, dispatch }: { plan: Plan; view: View; dispatch: Props['dispatch'] }) {
  const staged = useMemo<Plan>(() => ({ ...plan, line: { fourth: null, reply: null, fifth: null } }), [plan])
  const data = useRehearsal(staged, view)
  const { names, candidates } = data
  const lanes = useMemo(() => laneViews(staged, view, data), [staged, view, data])
  const origin = useRef<DOMRect | null>(null)
  const [every, setEvery] = useState(false)
  const take = (fourth: string) => {
    dispatch({ type: 'edit', label: `take ${names.of(fourth)} fourth`, change: (p) => takeFourth(p, fourth) })
    dispatch({ type: 'run' })
  }
  return (
    <main className="rehearse run">
      <section className="board" aria-label="The draft board">
        <ol className="order" aria-label="The last four picks, in order">
          <li><p><small>Our fourth</small><b>Open</b></p></li>
          <li><p><small>Their last two</small><b>Open</b></p></li>
          <li><p><small>Our last pick</small><b>Open</b></p></li>
        </ol>
        <div className="headline"><Headline text="Four picks are left. Who do we take first?" /></div>
        <div className="field-area lane-scale">
          <Board lanes={lanes} names={names} candidate={null} origin={origin} stamp="first" onRest={() => undefined} />
        </div>
      </section>
      <section className="notes" aria-label="Run-through">
        <header className="run-head"><p>Our fourth pick</p></header>
        <div className="panel">
          <div className="stack">
            <h2>{candidates.length ? 'Take one of ours' : 'Nobody on our team has a champion left to pick.'}</h2>
            <div className="evidence-wrap">
              <table className="evidence">
                <caption className="visually-hidden">Champions we could take fourth</caption>
                <tbody>
                  {(every ? candidates : candidates.slice(0, 7)).map((id) => (
                    <tr key={id}>
                      <th scope="row">
                        <button type="button" className="option" onClick={() => take(id)}>
                          <b>{names.of(id)}</b>
                          <small>{capital(joinWords(ROLES.filter((role) => plan.teams.us.players[role].pool.includes(id)).map((role) => playerName(plan, 'us', role)), 'or'))}</small>
                        </button>
                      </th>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {candidates.length > 7 && !every && <Button tone="text" onClick={() => setEvery(true)}>Show all {candidates.length}</Button>}
            <p className="quiet">After this they take two champions at once, and you get the last pick of the draft.</p>
          </div>
        </div>
      </section>
    </main>
  )
}

type Data = ReturnType<typeof useRehearsal>

function Headline({ text }: { text: string }) {
  return (
    <h1 key={text}>
      {text.split(/(?<=[.?]) (?=[A-Z])/).map((sentence) => <span key={sentence}>{sentence} </span>)}
    </h1>
  )
}

function headline(run: Run, data: Data, view: View, landed: { answer: OurAnswer | null; index: number } | null): string {
  const { names, result } = data
  if (!result) return ''
  if (result.answers.length === 0) return verdictHeadline(result, names)
  const pick = run.picks[run.at]
  if (!pick) {
    const homes = new Set(result.answers.map(homeOf))
    const ask = homes.size === 1 ? `Who should play ${lane([...homes][0]!)}?` : 'Who will you pick last?'
    return result.lineups.length > 1 ? `They could switch lanes. ${ask}` : result.assignmentCount === 1 ? `No swap this time. ${ask}` : ask
  }
  if (!run.shown || !landed?.answer) return `${names.of(pick.champion)} is locked in. Now they show their lanes.`
  return outcomeWords(landed.answer, landed.index, result, data, view)
}

/** What happened, in one sentence. A pick that holds everywhere says so instead of naming one matchup. */
function outcomeWords(answer: OurAnswer, index: number, result: PairResult, data: Data, view: View): string {
  if (answer.overall !== 'prepared') return statement(answer, index, data, view)
  return holds(data.names.of(answer.fifth), result.lineups.length)
}

const holds = (name: string, lineups: number): string =>
  lineups === 1 ? `${name} is ready for this one.` : lineups === 2 ? `${name} holds either way.` : `${name} holds against all ${count(lineups)} lineups.`

/** Before the pick: our options, and the ways this pair could turn out. */
function Lock({ data, view, pick, onLock, onNotes }: { data: Data; view: View; pick: OurAnswer | null; onLock: (option: OurAnswer, from: DOMRect | null) => void; onNotes: () => void }) {
  const { plan, names, result } = data
  if (!result) return null
  return (
    <div className="stack">
      <h2>Choose a champion</h2>
      <p className="choice-context">{choiceContext(plan, result, names)}</p>
      <OptionsTable plan={plan} names={names} result={result} answer={pick} lineupIndex={-1} open={view.notesOpen} trial={null} onChoose={pick ? undefined : onLock} onLineup={() => undefined} />
      {!view.notesOpen && <Button tone="text" onClick={onNotes}>See practice notes</Button>}
      <details className="possible"><summary>See possible lineups</summary><Ways result={result} names={names} /></details>
    </div>
  )
}

function choiceContext(plan: Plan, result: PairResult, names: Names): string {
  const homes = new Set(result.answers.map(homeOf))
  if (homes.size !== 1) return 'Choose your last champion. LastLock will check your team’s practice notes for each possible lineup.'
  const role = [...homes][0]!
  const player = plan.teams.us.players[role].name || 'Your ' + lane(role) + ' player'
  const opponents = [...new Set(result.lineups.map(l => l.lanes[role]))]
  if (opponents.length === 2) {
    return `${player} could face ${names.of(opponents[0]!)} or ${names.of(opponents[1]!)}. Choose before they reveal who goes ${lane(role)}.`
  }
  return `Pick for ${player}. LastLock will show whether your team has practised this matchup.`
}

const WAYS = 4

/** Every way this pair could line up, drawn as small plates so the coach can read them before choosing. */
function Ways({ result, names }: { result: PairResult; names: Names }) {
  const every = result.lineups.flatMap((entry) => entry.assignments)
  const moving = ROLES.filter((role) => every.some((assignment) => result.pair.includes(assignment[role])) || new Set(every.map((assignment) => assignment[role])).size > 1)
  return (
    <section className="ways">
      <h3>{every.length === 1 ? 'The only way they can line up' : `${Count(every.length)} ways they could line up`}</h3>
      <ul>
        {every.slice(0, WAYS).map((assignment, index) => (
          <li key={index}>
            {moving.map((role) => (
              <p key={role}>
                <span>{capital(lane(role))}</span> <b>{names.of(assignment[role])}</b>
              </p>
            ))}
          </li>
        ))}
      </ul>
      {every.length > WAYS && <p className="quiet">And {plural(every.length - WAYS, 'more', 'more')}. All of them are checked.</p>}
    </section>
  )
}

/** After the lanes are shown: whether anything would have held, and what our notes said. */
function Why({ data, review: seen, onLineup, onCloser, onPractice }: { data: Data; review: PairReview | null; onLineup: (key: string) => void; onCloser: () => void; onPractice: () => void }) {
  const { plan, names, result, answer, lineupIndex } = data
  if (!result || !seen) return null
  if (result.answers.length === 0) {
    return (
      <div className="stack">
        <h2>{verdictHeadline(result, names)}</h2>
        <p>Those were the only champions left that could complete our lineup. A different fourth pick may leave more.</p>
        <Button tone="text" onClick={onCloser}>Review all picks</Button>
      </div>
    )
  }
  const original = seen.matchup
  const opponent = original && result.lineups[lineupIndex]?.lanes[original.role]
  const active = original && opponent ? { ...original, theirs: opponent } : original
  const note = active && findRecord(plan, active)
  const drills = seen.repairs.length
  return (
    <div className="stack">
      <h2 className="answer">{verdictWords(seen, result, names)}</h2>
      {seen.outcome === 'caught' && !seen.better && result.lineups.length === 2 &&
        <p className="choice-context">Select an opponent’s name to see how the matchup changes.</p>}
      <OptionsTable plan={plan} names={names} result={result} answer={answer} lineupIndex={lineupIndex} open trial={null} onLineup={onLineup} />
      {active && (
        <div className="match-note" key={matchupKey(active)}>
          <b>{matchupWords(active, names)}</b>
          <p>{note?.note || (note ? 'No note for this matchup yet.' : 'Nobody has recorded this one yet.')}</p>
        </div>
      )}
      {drills > 0 && (
        <Button className="compare" tone="solid" onClick={onPractice}>
          {drills === 1 ? 'Preview the drill' : `Compare ${drills} drills`} <span aria-hidden="true">→</span>
        </Button>
      )}
      <Button tone="text" onClick={onCloser}>Review all picks</Button>
    </div>
  )
}

function verdictWords(seen: PairReview, result: PairResult, names: Names): string {
  const both = result.lineups.length === 1 ? 'was ready for this one' : result.lineups.length === 2 ? 'would have held either way' : 'would have held against every lineup'
  if (seen.outcome === 'held') return result.lineups.length === 1 ? 'That pick is practised.' : 'That pick works in every lineup.'
  if (seen.better) return `${names.of(seen.better)} ${both}.`
  return verdictHeadline(result, names)
}

/** Leaves the run-through with this pair on the board, where everything about it can be changed. */
const closer = (run: Run): Action => ({ type: 'closer', run })

/** What caught the coach, and what to do about it. No marks out of anything: each line is about the plan. */
function Summary({ plan, names, run, reviews, set, dispatch }: { plan: Plan; names: Names; run: Run; reviews: PairReview[]; set: (run: Run) => void; dispatch: Props['dispatch'] }) {
  const caught = reviews.filter((entry) => entry.outcome === 'caught' || entry.outcome === 'stuck')
  const unsure = reviews.filter((entry) => entry.outcome === 'unsure')
  const drills = new Set(plan.drills.map(matchupKey))
  const gaps = reviews.filter((entry) => entry.repairs.length > 0)
  const more = run.total - run.pairs.length
  const title = caught.length
    ? `${Count(caught.length)} ${caught.length === 1 ? 'pair' : 'pairs'} caught us.`
    : unsure.length
      ? `${Count(unsure.length)} ${unsure.length === 1 ? 'pair depends' : 'pairs depend'} on something we haven’t asked.`
      : 'Nothing they showed caught us.'
  return (
    <div className="stack run-summary">
      <h2>{title}</h2>
      <ul className="run-list">
        {reviews.map((entry, index) => (
          <li key={pairKey(entry.pair)} data-outcome={entry.outcome} data-chosen={index === run.at || undefined}>
            <button type="button" aria-pressed={index === run.at} onClick={() => set({ ...run, at: index, lineup: null })}>
              <Joint status={JOINT[entry.outcome]} />
              <b>{names.list(entry.pair)}</b>
              <span>{line(entry, plan, names)}</span>
            </button>
          </li>
        ))}
      </ul>
      {gaps.map((entry) => (
        <fieldset className="repairs" key={pairKey(entry.pair)}>
          <legend>
            {entry.repairs.length === 1 ? 'This would cover' : `Any one of these ${count(entry.repairs.length)} would cover`} {names.list(entry.pair)}
          </legend>
          {entry.repairs.slice(0, 5).map((matchup) => {
            const key = matchupKey(matchup)
            const title = matchupWords(matchup, names)
            return (
              <label className="tick" key={key}>
                <input
                  type="checkbox"
                  checked={drills.has(key)}
                  onChange={() => dispatch({ type: 'edit', label: `${drills.has(key) ? 'remove' : 'add'} the ${title} drill`, change: (p) => toggleDrill(p, matchup, !drills.has(key)) })}
                />
                <span>Practise {title}, {playerName(plan, 'us', matchup.role)}</span>
              </label>
            )
          })}
        </fieldset>
      ))}
      <div className="run-end">
        <Button tone="solid" onClick={() => dispatch({ type: 'to-sheet', run })}>Open the practice sheet</Button>
        <Button tone="text" onClick={() => dispatch({ type: 'run', before: run.before })}>Go through them again</Button>
        <Button
          tone="text"
          onClick={() => {
            dispatch({ type: 'edit', label: 'clear our fourth pick', change: (p) => ({ ...p, line: { fourth: null, reply: null, fifth: null } }) })
            dispatch({ type: 'run' })
          }}
        >
          Try another fourth pick
        </Button>
        {more > 0 && (
          <Button tone="text" onClick={() => dispatch({ type: 'run', before: run.before + run.pairs.length })}>
            Go through more of their {run.total} pairs
          </Button>
        )}
      </div>
      <p className="quiet">
        {teamName(plan, 'them')} always showed the lanes that were hardest on your pick.
        {more > 0 && ` These were ${run.pairs.length} of ${run.total} pairs.`}
      </p>
    </div>
  )
}

function line(entry: PairReview, plan: Plan, names: Names): string {
  if (entry.outcome === 'stuck' || !entry.pick) return 'They left us nothing to finish with.'
  const pick = names.of(entry.pick.champion)
  if (entry.outcome === 'held') return `${pick} held.`
  const other = entry.better ? ` ${names.of(entry.better)} was ready.` : ''
  if (entry.outcome === 'unsure') return `Ask ${playerName(plan, 'us', entry.matchup!.role)} about ${matchupWords(entry.matchup!, names)}.${other}`
  return `${pick} was caught by ${names.of(entry.matchup!.theirs)} ${lane(entry.matchup!.role)}.${other || ' No pick covers every lineup.'}`
}
