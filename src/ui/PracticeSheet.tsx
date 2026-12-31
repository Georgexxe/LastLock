import { useMemo, useState } from 'react'
import {
  capital,
  coverageWords,
  fullLineup,
  lane,
  lineupWords,
  matchupWords,
  uncapital,
  VERDICT_SHORT,
  verdictHeadline,
} from '../app/language'
import type { Action } from '../app/state'
import { Names, joinWords } from '../domain/names'
import { gameNumber, playerName, seriesScore, teamName } from '../domain/plan'
import { toProblem } from '../domain/problem'
import { matchupKey, ROLES, type ChampionId, type Plan, type Role } from '../domain/types'
import { Engine, explorePractice } from '../engine/engine'
import { Button, Status } from './bits'
import { laneKey } from './Rehearse'

const FAILING = new Set(['split', 'uncovered', 'fails-either-way', 'no-finish'])

/** One page to take into scrims. It is written from recorded practice; anything that hasn't happened says "would". */
export function PracticeSheet({ plan, dispatch }: { plan: Plan; dispatch: (action: Action) => void }) {
  const [allPairs, setAllPairs] = useState(false)
  const names = useMemo(() => new Names(plan.champions), [plan.champions])
  const { fourth, reply } = plan.line
  const sheet = useMemo(() => {
    if (!fourth) return null
    const problem = toProblem(plan)
    const engine = new Engine(problem)
    if (!engine.candidates().includes(fourth)) return null
    const current = engine.analyseFourth(fourth)
    const open = current.pairs.filter((pair) => pair.verdict !== 'covered')
    const chosen =
      (reply && open.find((pair) => pair.pair.every((id) => reply.includes(id)))) ??
      open.find((pair) => FAILING.has(pair.verdict)) ??
      open[0]
    const shown = chosen?.pair ?? reply ?? current.pairs[0]?.pair
    return {
      current,
      open,
      focus: shown ? engine.analysePair(fourth, shown) : null,
      drills: plan.drills.map((drill) => ({ drill, option: explorePractice(problem, fourth, drill) })),
      fallbacks: engine
        .candidates()
        .filter((id) => id !== fourth)
        .map((id) => engine.analyseFourth(id))
        .filter((entry) => entry.coversAll),
    }
  }, [plan, fourth, reply])
  const licensed = plan.source.kind === 'licensed-local'

  if (!sheet || !fourth) {
    return (
      <main className="sheet-screen">
        <article className="sheet">
          <h1>There’s no draft to write up yet.</h1>
          <p>Choose our fourth pick on the board first.</p>
          <Button tone="solid" onClick={() => dispatch({ type: 'go', screen: 'rehearse' })}>
            Back to the board
          </Button>
        </article>
      </main>
    )
  }
  const { current, focus, open, drills, fallbacks } = sheet
  const score = seriesScore(plan)
  const checked = ROLES.filter((role) => plan.lanesChecked.includes(role))
  const failing = focus !== null && FAILING.has(focus.verdict)
  return (
    <main className="sheet-screen">
      <div className="sheet-tools">
        <label className="tick">
          <input type="checkbox" checked={allPairs} onChange={() => setAllPairs(!allPairs)} />
          <span>Include all {current.pairs.length} pairs</span>
        </label>
        {licensed ? (
          <p>This plan includes licensed match history, so it can’t be printed.</p>
        ) : (
          <Button tone="solid" onClick={() => window.print()}>
            Print this sheet
          </Button>
        )}
      </div>
      <article className="sheet">
        <header className="sheet-head">
          <p>
            {plan.source.kind === 'example' ? 'Sample draft' : plan.title || 'Practice sheet'}
          </p>
          <p>
            {teamName(plan, 'us')} against {teamName(plan, 'them')}
            {plan.kind === 'series' && `  ${score.us}–${score.them}`}
          </p>
        </header>

        <h1>{plan.kind === 'series' ? 'Game ' + gameNumber(plan) : 'Practice'} — {checked.length === 1 ? capital(lane(checked[0]!)) + ' lane' : 'Last pick'}</h1>
        <p className="sheet-finding">
          {focus?.verdict === 'split' && focus.lineups.length === 2
            ? `${names.list(focus.pair)} can swap lanes. No single pick covers both lineups.`
            : focus && failing
            ? `If we take ${names.of(fourth)} and they take ${names.list(focus.pair)}, ${lowerFirst(verdictHeadline(focus, names))}`
            : focus && focus.verdict === 'check'
              ? `After ${names.of(fourth)}, ${lowerFirst(verdictHeadline(focus, names))}`
              : `After ${names.of(fourth)} fourth, ${uncapital(coverageWords(current))}.`}
        </p>
        <p className="sheet-lead">Ready for {current.covered} of {current.pairs.length} opposing pairs after {names.of(fourth)}.</p>

        {focus && checked.length > 0 && focus.answers.length > 0 && (
          <section>
            <h2>Matchups today</h2>
            <div className="grid-scroll">
              <table className="sheet-table">
                <thead>
                  <tr>
                    <th scope="col">Our last pick</th>
                    {focus.lineups.slice(0, 5).map((entry) => (
                      <th scope="col" key={laneKey(entry.lanes)}>
                        If {lineupWords(entry.lanes, names)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {focus.answers.slice(0, 10).map((answer) => (
                    <tr key={`${answer.fifth}:${laneKey(answer.lanes)}`}>
                      <th scope="row">
                        {names.of(answer.fifth)} <small>{placement(answer.fifth, answer.lanes, names)}</small>
                      </th>
                      {answer.cells.slice(0, 5).map((cell, index) => (
                        <td key={index}>
                          <Status status={cell.status} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(focus.answers.length > 10 || focus.lineups.length > 5) && (
              <p>
                This table shows part of {focus.answers.length} options against {focus.lineups.length}{' '}
                lineups. The rest are in the plan.
              </p>
            )}
          </section>
        )}

        <section className={drills.length ? undefined : 'screen-only'}>
          <h2>Next practice</h2>
          {drills.length === 0 ? (
            <p>
              Choose a matchup for your next session.{' '}
              <Button
                tone="text"
                className="screen-only"
                onClick={() => dispatch({ type: 'choose-drill' })}
              >
                Choose a drill
              </Button>
            </p>
          ) : (
            <ol className="sheet-drills">
              {drills.map(({ drill, option }) => (
                <li key={matchupKey(drill)}>
                  <b>{matchupWords(drill, names)}</b>
                  <p>
                    {plan.teams.us.players[drill.role].name
                      ? `${playerName(plan, 'us', drill.role)}, ${lane(drill.role)}`
                      : capital(playerName(plan, 'us', drill.role))}
                    .{' '}
                    {option.covered > current.covered
                      ? `If practised, we’d cover ${option.covered} of ${option.total} pairs.`
                      : 'On its own this wouldn’t cover another pair.'}
                  </p>
                  <p className="write-in">
                    <span>What we saw</span>
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="sheet-columns">
          <section>
            <h2>Backup plan</h2>
            <p>
              {open.length === 0
                ? `${names.of(fourth)} fourth already holds against every pair we expect.`
                : fallbacks.length > 0
                  ? `Take ${names.list(
                      fallbacks.map((entry) => entry.fourth),
                      'or',
                    )} fourth. Every pair we expect would then have a prepared answer.`
                  : 'No other fourth pick covers every pair we expect today, so this gap is still there.'}
            </p>
          </section>
          <section>
            <h2>After practice</h2>
            <p>
              {drills.length > 0
                ? 'Ask each player which matchup they’d take on stage. Update the practice notes before the next draft.'
                : 'When a player changes their picks, run the draft again.'}
            </p>
          </section>
        </div>

        <section className="sheet-note" data-empty={!plan.coachNote || undefined}>
          <h2>
            <label htmlFor="coach-note">Coach’s note</label>
          </h2>
          <textarea
            id="coach-note"
            className="input"
            rows={2}
            maxLength={1000}
            placeholder="Add a note for the players"
            value={plan.coachNote}
            onChange={(event) =>
              dispatch({
                type: 'edit',
                label: 'rename the note',
                change: (p) => ({ ...p, coachNote: event.target.value }),
              })
            }
          />
          <p className="print-only">{plan.coachNote}</p>
        </section>

        {allPairs && (
          <section className="sheet-pairs">
            <h2>Every pair after {names.of(fourth)}</h2>
            <div className="grid-scroll">
              <table className="sheet-table">
                <thead>
                  <tr>
                    <th scope="col">They take</th>
                    <th scope="col">Result today</th>
                    <th scope="col">Our lineup</th>
                  </tr>
                </thead>
                <tbody>
                  {current.pairs.map((pair) => (
                    <tr key={pair.pair.join('+')}>
                      <th scope="row">{names.list(pair.pair)}</th>
                      <td>{VERDICT_SHORT[pair.verdict]}</td>
                      <td>
                        {pair.verdict === 'covered' && pair.witness ? fullLineup(pair.witness, names) : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <footer className="sheet-scope">
          {checked.length ? `Practice notes cover ${joinWords(checked.map(lane))}.` : 'Champion availability only.'}
          {plan.kind === 'quick' && ' Earlier picks and bans are excluded.'}
        </footer>
      </article>
    </main>
  )
}

/** "top", or "mid, with Ahri bot" when more than one of our lanes is being checked. */
function placement(fifth: ChampionId, lanes: Partial<Record<Role, ChampionId>>, names: Names): string {
  const entries = ROLES.filter((role) => lanes[role])
  const home = entries.find((role) => lanes[role] === fifth)
  const others = entries
    .filter((role) => role !== home)
    .map((role) => `${names.of(lanes[role]!)} ${lane(role)}`)
  return [home ? lane(home) : '', others.length ? `with ${joinWords(others)}` : ''].filter(Boolean).join(', ')
}

const lowerFirst = (text: string): string =>
  /^(We|They|One|No|Nothing) /.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text
