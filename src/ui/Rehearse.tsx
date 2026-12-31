import { useEffect, useMemo, useRef, useState } from 'react'
import { clearFifth, takeFourth } from '../app/edits'
import { firstWeakness } from '../app/run'
import { capital, count, lane, lineupWords, obstacleWords, plural, verdictHeadline } from '../app/language'
import type { Action, View } from '../app/state'
import type { Analysis } from '../analysis/protocol'
import { Names, joinWords } from '../domain/names'
import { gameNumber, playerName, seriesScore, teamName } from '../domain/plan'
import { isAnonymous, toProblem } from '../domain/problem'
import { matchupKey, ROLES, type ChampionId, type Plan, type Role } from '../domain/types'
import { Engine, withPractice } from '../engine/engine'
import type { OurAnswer, PairResult, TheirLineup } from '../engine/types'
import { stillness, TIME } from '../motion/motion'
import { Board, type LaneState, type LaneView } from './Board'
import { Button, SwapGlyph } from './bits'
import { Notes } from './notes/Notes'

export const laneKey = (lanes: Partial<Record<Role, ChampionId>>): string => ROLES.map((role) => lanes[role] ?? '').join('|')

interface Props {
  plan: Plan
  view: View
  analysis: Analysis | null
  dispatch: (action: Action) => void
  announce: (text: string) => void
}

export interface Rehearsal {
  plan: Plan
  names: Names
  /** The current pair, with the previewed matchup counted when a preview is on. */
  result: PairResult | null
  /** The same pair from recorded practice alone. */
  recorded: PairResult | null
  answer: OurAnswer | null
  lineup: TheirLineup | null
  lineupIndex: number
  candidates: ChampionId[]
  /** Our fourth pick is no longer possible. */
  blocked: boolean
}

export function useRehearsal(plan: Plan, view: View): Rehearsal {
  const names = useMemo(() => new Names(plan.champions), [plan.champions])
  const problem = useMemo(() => toProblem(plan), [plan])
  const engine = useMemo(() => new Engine(problem), [problem])
  const trial = useMemo(() => (view.preview ? new Engine(withPractice(problem, view.preview)) : null), [problem, view.preview])
  const { fourth, reply, fifth } = plan.line
  return useMemo(() => {
    const candidates = engine.candidates()
    const blocked = fourth !== null && !candidates.includes(fourth)
    const recorded = fourth && reply ? engine.analysePair(fourth, reply) : null
    const result = trial && recorded ? trial.analysePair(fourth!, reply!) : recorded
    const wanted = fifth && result ? laneKey(pick(fifth.assignment, plan.lanesChecked)) : ''
    const answer = (fifth && result?.answers.find((a) => a.fifth === fifth.champion && laneKey(a.lanes) === wanted)) || null
    const found = result?.lineups.findIndex((l) => laneKey(l.lanes) === view.lineup) ?? -1
    const lineupIndex = Math.max(0, found)
    return { plan, names, result, recorded, answer, lineup: result?.lineups[lineupIndex] ?? null, lineupIndex, candidates, blocked }
  }, [plan, names, engine, trial, fourth, reply, fifth, view.lineup])
}

export const pick = (assignment: Record<Role, ChampionId>, roles: readonly Role[]) =>
  Object.fromEntries(roles.map((role) => [role, assignment[role]])) as Partial<Record<Role, ChampionId>>

export function Rehearse({ plan, view, analysis, dispatch, announce }: Props) {
  const data = useRehearsal(plan, view)
  const { names, result, answer, lineup, lineupIndex, blocked } = data
  const { fourth, fifth } = plan.line
  const origin = useRef<DOMRect | null>(null)
  const reveal = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lanes = useMemo(() => laneViews(plan, view, data), [plan, view, data])
  const [landed, setLanded] = useState<{ lineup: TheirLineup | null; answer: OurAnswer | null; index: number }>({ lineup, answer, index: lineupIndex })

  const latest = useRef({ plan, view })
  latest.current = { plan, view }
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  // On a phone the options sit below the board, so bring the board back when something on it changes.
  const line = `${fourth}/${plan.line.reply}/${fifth?.champion}/${view.preview?.ours}`
  const seen = useRef(line)
  useEffect(() => {
    if (seen.current === line) return
    seen.current = line
    if (!isStacked() || view.tab === 'practice') return
    document.querySelector('.board')?.scrollIntoView({ behavior: stillness() ? 'auto' : 'smooth', block: 'start' })
  }, [line, view.tab])

  const onRest = () => {
    setLanded({ lineup, answer, index: lineupIndex })
    const next = reveal.current
    reveal.current = null
    if (next && next !== laneKey(lineup?.lanes ?? {})) {
      // The reveal is dropped if the coach has changed anything by the time it is due.
      const due = latest.current
      timer.current = setTimeout(() => {
        if (latest.current.plan === due.plan && latest.current.view === due.view) dispatch({ type: 'view', view: { lineup: next } })
      }, stillness() ? 0 : TIME.hold)
    } else if (answer && lineup) announce(`${lineupWords(lineup.lanes, names)}. ${statement(answer, lineupIndex, data, view)}`)
  }

  const choose = (option: OurAnswer, from: DOMRect | null, showLineup?: number) => {
    origin.current = option.fifth === fifth?.champion || isStacked() ? null : from
    const weak = firstWeakness(option)
    reveal.current = showLineup === undefined && weak >= 0 && result ? laneKey(result.lineups[weak]!.lanes) : null
    const lineupView = showLineup === undefined || !result ? {} : { lineup: laneKey(result.lineups[showLineup]!.lanes) }
    dispatch({
      type: 'edit',
      label: `pick ${names.of(option.fifth)} last`,
      change: (p) => ({ ...p, line: { ...p.line, fifth: { champion: option.fifth, assignment: option.assignments[0]! } } }),
      view: { notesOpen: true, ...lineupView },
    })
  }

  const lineupCount = result?.lineups.length ?? 0
  // Says why a lane on the board reads "Not checked".
  const checked = ROLES.filter((role) => plan.lanesChecked.includes(role)).map(lane)
  const scope = checked.length && lanes.some((view) => !plan.lanesChecked.includes(view.role)) ? `Checking ${joinWords(checked)} only` : ''
  const swap = () => {
    if (lineupCount < 2 || !result) return
    reveal.current = null
    dispatch({ type: 'view', view: { lineup: laneKey(result.lineups[(lineupIndex + 1) % lineupCount]!.lanes) } })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return
      if (event.key.toLowerCase() === 's') swap()
      else if (event.key === 'Escape' && view.preview) dispatch({ type: 'view', view: { preview: null } })
      else if (/^[1-9]$/.test(event.key) && view.tab === 'pair') {
        const buttons = document.querySelectorAll<HTMLButtonElement>('.option')
        buttons[Number(event.key) - 1]?.click()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const back = [...view.trail].reverse().find((line) => line.fourth && line.fourth !== fourth && data.candidates.includes(line.fourth))
  const lineupText = result && lineupCount > 1 ? `${lineupIndex + 1} of ${lineupCount}` : null
  const others = ROLES.filter((role) => !lanes.some((entry) => entry.role === role))

  return (
    <main className={`rehearse${view.preview ? ' is-trial' : ''}`}>
      <section className="board" aria-label="The draft board">
        {view.preview ? (
          <div className="trial-bar">
            <p>
              <strong>Practice preview</strong> <span>{names.of(view.preview.ours)} into {names.of(view.preview.theirs)}</span>
            </p>
            <Button tone="solid" onClick={() => dispatch({ type: 'view', view: { preview: null } })} shortcut="Escape">
              End preview
            </Button>
          </div>
        ) : (
          <Order plan={plan} names={names} blocked={blocked} dispatch={dispatch} />
        )}
        <Headline data={data} view={view} landed={landed} analysis={analysis} back={back?.fourth ?? null} dispatch={dispatch} />
        <div className="field-area lane-scale">
          <Board lanes={lanes} names={names} candidate={fifth?.champion ?? null} origin={origin} stamp={`${line}#${lineup && laneKey(lineup.lanes)}#${answer?.cells[lineupIndex]?.status}`} onRest={onRest} />
          {result && lineupCount > 0 && (
            <div className="swap-row">
              {lineupCount === 1 ? (
                <p>They can only line up one way with this pair.</p>
              ) : (
                <Button tone="line" className="swap" onClick={swap} shortcut="s">
                  <SwapGlyph />
                  {lineupCount === 2 ? 'Swap their lanes' : 'Show their next lineup'}
                </Button>
              )}
              <span className="swap-count">
                {lineupText && lineupCount > 2 && <>Lineup {lineupText}. </>}
                {scope}
              </span>
            </div>
          )}
        </div>
        <Context plan={plan} names={names} data={data} others={others} />
      </section>
      <Notes data={data} view={view} analysis={analysis} dispatch={dispatch} choose={choose} />
    </main>
  )
}

/** One column: the notes follow the board instead of sitting beside it. */
export const isStacked = (): boolean => window.matchMedia('(max-width: 960px)').matches

export const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (/^(input|textarea|select)$/i.test(target.tagName) || target.closest('dialog') !== null)

/** The two or more lanes worth showing at full size, with whoever is in them right now. */
export function laneViews(plan: Plan, view: View, data: Rehearsal): LaneView[] {
  const { result, answer, lineup, blocked } = data
  const { fourth, fifth } = plan.line
  const ours: Partial<Record<Role, ChampionId>> = {}
  if (fifth && answer) Object.assign(ours, fifth.assignment)
  else if (result?.answers.length) {
    // Before a pick, only show our champions whose role is already certain.
    for (const role of ROLES) {
      const seen = new Set(result.answers.flatMap((a) => a.assignments.map((assignment) => assignment[role])))
      if (seen.size === 1 && !result.finishes.includes([...seen][0]!)) ours[role] = [...seen][0]
    }
  } else if (fourth && !blocked) {
    const homes = ROLES.filter((role) => plan.teams.us.players[role].pool.includes(fourth))
    const home = plan.teams.us.pins[fourth] ?? homes.find((role) => !plan.lanesChecked.includes(role)) ?? homes[0]
    if (home) ours[home] = fourth
  }
  const theirs = lineup?.assignments[0]
  const shown = new Set<Role>(plan.lanesChecked)
  if (result) {
    for (const role of ROLES) {
      if (new Set(result.lineups.flatMap((l) => l.assignments.map((a) => a[role]))).size > 1) shown.add(role)
      if (result.pair.some((champion) => theirs?.[role] === champion)) shown.add(role)
    }
  } else {
    const open = plan.kind === 'quick' ? plan.openRoles.them : ROLES.filter((role) => plan.teams.them.players[role].pool.some((c) => !plan.picks.them.includes(c)))
    open.forEach((role) => shown.add(role))
  }
  for (const role of ROLES) if (ours[role] && (ours[role] === fourth || ours[role] === fifth?.champion)) shown.add(role)

  return ROLES.filter((role) => shown.has(role)).map((role) => {
    const mine = ours[role] && !isAnonymous(ours[role]) ? ours[role] : null
    const other = theirs?.[role] && !isAnonymous(theirs[role]) ? theirs[role] : null
    let state: LaneState = 'open'
    let trial = false
    if (!plan.lanesChecked.includes(role)) state = mine && other ? 'unchecked' : 'open'
    else if (mine && other && fifth) {
      const record = plan.matchups.find((m) => m.playerId === plan.teams.us.players[role].id && matchupKey(m) === matchupKey({ role, ours: mine, theirs: other }))
      trial = view.preview !== null && matchupKey(view.preview) === matchupKey({ role, ours: mine, theirs: other })
      state = trial ? 'prepared' : (record?.status ?? 'unknown')
    }
    return {
      role, ours: mine, theirs: other, state, trial,
      ourPlayer: plan.teams.us.players[role].name, theirPlayer: plan.teams.them.players[role].name,
    }
  })
}

export function statement(answer: OurAnswer, index: number, data: Rehearsal, view: View): string {
  const cell = answer.cells[index]
  if (!cell) return ''
  const { names, plan } = data
  const theirs = data.result?.lineups[index]?.lanes ?? {}
  if (cell.status === 'prepared') {
    const against = ROLES.filter((role) => answer.lanes[role]).map((role) => `${names.of(answer.lanes[role]!)} against ${names.of(theirs[role]!)}`)
    const trial = view.preview && theirs[view.preview.role] === view.preview.theirs && answer.lanes[view.preview.role] === view.preview.ours
    if (trial) return `After practice, you’d be ready for ${joinWords(against)}.`
    const roles = ROLES.filter((role) => answer.lanes[role])
    const subject = roles.length === 1 ? capital(playerName(plan, 'us', roles[0]!)) : 'Your team'
    return `${subject} has practised ${joinWords(against)}.`
  }
  const problem = (cell.unprepared[0] ?? cell.unknown[0])!
  const player = playerName(plan, 'us', problem.role)
  return cell.status === 'unprepared'
    ? `${capital(player)} needs practice playing ${names.of(problem.ours)} against ${names.of(problem.theirs)}.`
    : `Ask ${player} about ${names.of(problem.ours)} against ${names.of(problem.theirs)}.`
}

/** The one large sentence on the board. It changes when the plates come to rest, not before. */
function Headline({ data, view, landed, analysis, back, dispatch }: {
  data: Rehearsal
  view: View
  landed: { lineup: TheirLineup | null; answer: OurAnswer | null; index: number }
  analysis: Analysis | null
  back: ChampionId | null
  dispatch: (action: Action) => void
}) {
  const { plan, names, result, blocked, answer } = data
  const { fourth, reply } = plan.line
  let title: string
  let detail = ''
  let broken = false
  if (blocked && fourth) {
    broken = true
    title = `${names.of(fourth)} fourth is no longer possible.`
    detail = `Nobody on ${teamName(plan, 'us')} can play it now.`
  } else if (!fourth) {
    title = 'Who do we take fourth?'
    detail = 'Choose a fourth pick to see which pairs they could answer with.'
  } else if (!reply || !result) {
    const current = analysis?.recorded.current
    title = `We took ${names.of(fourth)}.`
    if (current) {
      if (current.finishesBefore.length === 0) {
        broken = true
        title = `${names.of(fourth)} fourth leaves us stuck.`
        detail = obstacleWords(current, names)
      } else if (current.pairs.length === 0) detail = 'No pair fits the champions you expect from them. Add to their players’ lists to continue.'
      else title = `We took ${names.of(fourth)}. They have ${plural(current.pairs.length, 'pair')} left.`
    }
  } else if (!landed.answer || !answer) {
    const roles = new Set(result.answers.map((option) => ROLES.find((role) => option.assignments[0]![role] === option.fifth)!))
    const ask = roles.size === 1 ? `Who should play ${lane([...roles][0]!)}?` : 'Who would you lock in last?'
    if (result.answers.length === 0 || result.lineups.length === 0) {
      broken = result.verdict === 'no-finish' || result.verdict === 'blocked-earlier'
      title = verdictHeadline(result, names)
    } else title = result.lineups.length > 1 ? `They could switch lanes. ${ask}` : ask
  } else {
    const cell = landed.answer.cells[landed.index]
    title = statement(landed.answer, landed.index, data, view)
    broken = cell?.status === 'unprepared'
  }
  return (
    <div className="headline" data-broken={broken || undefined}>
      <h1 key={title}>
        {title.split(/(?<=[.?]) (?=[A-Z])/).map((sentence) => (
          <span key={sentence}>{sentence} </span>
        ))}
      </h1>
      {(detail || (back && (blocked || !reply))) && (
        <div className="headline-side">
          {detail && <p>{detail}</p>}
          {back && (blocked || !reply) && (
            <Button
              tone={blocked ? 'solid' : 'line'}
              onClick={() =>
                dispatch({
                  type: 'edit',
                  label: `return to ${names.of(back)}`,
                  change: (p) => returnTo(p, view, back),
                  view: { tab: 'pair', lineup: null, notesOpen: false },
                })
              }
            >
              Return to {names.of(back)}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** Goes back to an earlier fourth pick with the reply it had. */
function returnTo(plan: Plan, view: View, fourth: ChampionId): Plan {
  const line = [...view.trail].reverse().find((entry) => entry.fourth === fourth)
  const restored = takeFourth({ ...plan, line: { fourth: null, reply: line?.reply ?? null, fifth: null } }, fourth)
  return clearFifth(restored)
}

/** The last four picks in the order they happen. */
function Order({ plan, names, blocked, dispatch }: { plan: Plan; names: Names; blocked: boolean; dispatch: (action: Action) => void }) {
  const { fourth, reply, fifth } = plan.line
  const go = (tab: View['tab']) => () => dispatch({ type: 'view', view: { tab } })
  return (
    <ol className="order" aria-label="The last four picks, in order">
      <li data-side="us" data-blocked={blocked || undefined}>
        <button type="button" onClick={go('fourth')} aria-label={`Our fourth pick: ${fourth ? names.of(fourth) : 'open'}. Compare fourth picks`}>
          <small>Our fourth</small>
          <b>{fourth ? names.of(fourth) : 'Open'}</b>
        </button>
      </li>
      <li data-side="them">
        <button type="button" onClick={go('pairs')} aria-label={`Their last two picks: ${reply ? names.list(reply) : 'open'}. See all their pairs`}>
          <small>Their last two</small>
          <b>{reply ? names.list(reply) : 'Open'}</b>
        </button>
      </li>
      <li data-side="us">
        <button type="button" onClick={go('pair')} aria-label={`Our last pick: ${fifth ? names.of(fifth.champion) : 'open'}. See our options`}>
          <small>Our last pick</small>
          <b>{fifth ? names.of(fifth.champion) : 'Open'}</b>
        </button>
      </li>
    </ol>
  )
}

/** The rest of the draft: settled lanes, the score, and what earlier games removed. */
export function Context({ plan, names, data, others }: { plan: Plan; names: Names; data: Rehearsal; others: Role[] }) {
  const score = seriesScore(plan)
  const ours = plan.line.fifth?.assignment ?? data.result?.answers[0]?.assignments[0] ?? data.result?.witness
  const theirs = data.lineup?.assignments[0]
  if (plan.kind === 'quick') {
    return (
      <div className="context">
        <p>Quick draft excludes earlier picks and bans.</p>
      </div>
    )
  }
  const settled = (team: 'us' | 'them', role: Role): string => {
    const assigned = (team === 'us' ? ours : theirs)?.[role]
    const picks = plan.picks[team].filter((champion) => plan.teams[team].players[role].pool.includes(champion))
    return assigned ? names.of(assigned) : names.list(picks, 'or') || 'Open'
  }
  return (
    <div className="context">
      <details className="history">
        <summary>
          <span>Game {gameNumber(plan)}</span>
          <span>{teamName(plan, 'us')} {score.us}–{score.them} {teamName(plan, 'them')}</span>
          <u>Draft details</u>
        </summary>
        <div className="history-body">
          {others.length > 0 && (
            <dl>
              {others.map((role) => (
                <div key={role}>
                  <dt>{capital(lane(role))}</dt>
                  <dd>
                    {settled('us', role)} <span>against</span> {settled('them', role)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {plan.games.map((game, index) => (
            <p key={index}>
              <b>Game {index + 1}</b> {names.list([...game.picks.us, ...game.picks.them])}
            </p>
          ))}
          <p>
            <b>Bans this game</b> {names.list([...plan.bans.us, ...plan.bans.them].filter((ban) => ban !== null)) || 'None'}
          </p>
          {plan.games.length > 0 && <p>Every champion picked in an earlier game is out for both teams. Bans last one game.</p>}
        </div>
      </details>
    </div>
  )
}

export const pairWords = (n: number): string => `${count(n)} ${n === 1 ? 'pair' : 'pairs'}`
