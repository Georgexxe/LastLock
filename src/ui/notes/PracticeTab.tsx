import { useEffect, useMemo, useRef, useState } from 'react'
import { drillOrder } from '../../app/drillOrder'
import { findRecord, sameLineup, toggleDrill } from '../../app/edits'
import type { Action } from '../../app/state'
import { capital, lane, matchupWords } from '../../app/language'
import { Engine } from '../../engine/engine'
import { toProblem } from '../../domain/problem'
import { playerName } from '../../domain/plan'
import { matchupKey, type ChampionId, type Matchup, type Plan } from '../../domain/types'
import { isStacked, laneKey } from '../Rehearse'
import { stillness } from '../../motion/motion'
import { Button } from '../bits'
import type { NotesProps } from './Notes'

/** How many open matchups to list before asking. */
const SHORT = 8

/** Matchups worth taking into scrims, and what each one would change. Trying one never records it as practised. */
export function PracticeTab({ data, view, analysis, dispatch }: NotesProps) {
  const { plan, names, blocked } = data
  const { fourth } = plan.line
  const [every, setEvery] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!view.preview || !isStacked()) return
    const frame = requestAnimationFrame(() => {
      actions.current?.scrollIntoView({ block: 'nearest', behavior: stillness() ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [view.preview, plan.drills])
  const focus = view.drillFocus
  const [locked] = useState(() => focus?.locked ?? plan.line.fifth?.champion ?? null)
  const choices = useMemo(() => {
    if (!fourth || blocked) return []
    const all = focus?.choices ?? [...openMatchups(plan, fourth), ...plan.shortlist, ...plan.drills]
    const available = new Map(all.filter(m => findRecord(plan, m)?.status !== 'prepared').map(m => [matchupKey(m), m]))
    return drillOrder([...available.values()], locked)
  }, [plan, fourth, blocked, focus, locked])

  if (!fourth || blocked) return <div className="stack"><h2>Choose your fourth pick first.</h2>
    <p>Then you can see which matchups need practice.</p></div>
  if (!choices.length) return <div className="stack"><h2>No more drills to plan</h2>
    <p>Try another fourth pick to check a different draft.</p></div>

  const current = analysis?.recorded.current
  const projected = view.preview ? analysis?.previewed?.current : null
  const selected = choices.find(m => matchupKey(m) === (view.preview ? matchupKey(view.preview) : null)) ?? choices[0]!
  const key = matchupKey(selected)
  const active = view.preview !== null && matchupKey(view.preview) === key
  const saved = new Set(plan.drills.map(matchupKey))
  const added = saved.has(key)
  const options = new Map(analysis?.practice.map(o => [matchupKey(o.change), o]))
  const shown = every ? choices : choices.slice(0, SHORT)
  const player = playerName(plan, 'us', selected.role)
  const oneLane = choices.every(m => m.role === selected.role)
  const choose = (m: Matchup) => {
    dispatch(tryMatchup(plan, m, options.get(matchupKey(m))?.repaired[0] ?? null))
  }
  const total = current?.pairs.length ?? 0
  const ready = current?.covered ?? 0
  const possible = projected?.covered ?? ready
  const title = matchupWords(selected, names)
  const opponent = plan.line.reply && names.list(plan.line.reply)
  return (
    <div className="stack practice">
      <h2>{oneLane && plan.teams.us.players[selected.role].name ? `${player}’s next practice` : 'Plan the next practice'}</h2>
      <p className="choice-context">For each pair the other team could pick, we checked whether you have a practised answer even if they swap lanes.</p>
      <div className="coverage" aria-live="polite">
        <p><b>{projected ? 'With this drill' : 'Ready today'}</b>
          <strong>{current ? `${possible} of ${total} pairs` : 'Checking…'}</strong>
        </p>
        {total > 0 && <div className="coverage-track" aria-hidden="true">
          <span style={{ transform: `scaleX(${possible / total})` }} />
          <span style={{ transform: `scaleX(${ready / total})` }} />
        </div>}
        <p className="quiet">{projected
          ? `Your team is ready for ${ready} of ${total} pairs today. Adding a drill only schedules it.`
          : focus && opponent ? `Your team needs an answer to ${opponent}. Pick a matchup below to see what practising it would change.` : 'Choose a matchup to see what practice would change.'}</p>
      </div>
      <ul className="drills" aria-label="Practice options">
        {shown.map(m => {
          const id = matchupKey(m)
          const who = plan.teams.us.players[m.role].name ? playerName(plan, 'us', m.role) + ' / ' + capital(lane(m.role)) : capital(lane(m.role))
          const trying = active && key === id
          return (
            <li key={id}>
              <button type="button" className="drill-choice" aria-pressed={trying} onClick={() => choose(m)}>
                <span><b>{matchupWords(m, names)}</b>{!oneLane && <small>{who}</small>}</span>
                <span className="drill-state">{saved.has(id) ? 'On sheet' : trying ? 'Previewing' : 'Preview'}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {choices.length > shown.length && <Button tone="text" onClick={() => setEvery(true)}>Show all {choices.length} matchups</Button>}
      <div className="practice-actions" ref={actions}>
        {active && <div className="drill-decision" key={key}>
          {findRecord(plan, selected)?.status !== 'unprepared' && <p>Ask {player} about this matchup first.</p>}
          <Button tone={added ? 'text' : 'solid'} onClick={() => dispatch({ type: 'edit',
            label: `${added ? 'remove' : 'add'} the ${title} drill`,
            change: p => toggleDrill(p, selected, !added) })}>
            {added ? 'Remove from practice plan' : 'Add to practice plan'}
          </Button>
        </div>}
        {plan.drills.length > 0 && <Button className="view-drills" tone="solid" onClick={() => dispatch({ type: 'go', screen: 'sheet' })}>
          View practice plan ({plan.drills.length}) <span aria-hidden="true">→</span>
        </Button>}
      </div>
    </div>
  )
}

/** Puts the matchup itself on the board, so the coach sees the joint that would close. */
export function tryMatchup(plan: Plan, matchup: Matchup, repaired: [ChampionId, ChampionId] | null): Action {
  const { fourth, reply } = plan.line
  const engine = new Engine(toProblem(plan))
  const holds = (pair: [ChampionId, ChampionId] | null) => {
    if (!fourth || !pair) return null
    const result = engine.analysePair(fourth, pair)
    const answer = result.answers.find((option) => option.lanes[matchup.role] === matchup.ours)
    const lineup = result.lineups.find((entry) => entry.lanes[matchup.role] === matchup.theirs)
    return answer && lineup ? { pair, answer, lineup } : null
  }
  const found = holds(reply) ?? holds(repaired) ?? (fourth ? engine.pairsAfter(fourth).map(holds).find(Boolean) : null)
  if (!found) return { type: 'view', view: { preview: matchup } }
  const { pair, answer, lineup } = found
  return {
    type: 'edit',
    label: 'put a matchup on the board',
    change: (p) => {
      const same = p.line.fifth && sameLineup(p.line.fifth.assignment, answer.assignments[0]!) && p.line.reply?.every((id) => pair.includes(id))
      return same ? p : { ...p, line: { ...p.line, reply: p.line.reply && holds(reply) ? p.line.reply : pair, fifth: { champion: answer.fifth, assignment: answer.assignments[0]! } } }
    },
    view: { preview: matchup, lineup: laneKey(lineup.lanes), notesOpen: true },
  }
}

/** Every matchup that isn't practised and belongs to a pair without a shared answer. */
export function openMatchups(plan: NotesProps['data']['plan'], fourth: string): Matchup[] {
  const engine = new Engine(toProblem(plan))
  const found = new Map<string, Matchup>()
  // The pair on the board comes first, then the rest in order.
  const reply = plan.line.reply
  const pairs = engine.pairsAfter(fourth)
  const here = pairs.filter((pair) => reply && pair.every((id) => reply.includes(id)))
  for (const pair of [...here, ...pairs.filter((entry) => !here.includes(entry))]) {
    const result = engine.analysePair(fourth, pair)
    if (result.verdict === 'covered') continue
    for (const answer of result.answers) {
      for (const cell of answer.cells) for (const matchup of [...cell.unprepared, ...cell.unknown]) found.set(matchupKey(matchup), matchup)
    }
    if (found.size > 60) break
  }
  return [...found.values()].slice(0, 60)
}
