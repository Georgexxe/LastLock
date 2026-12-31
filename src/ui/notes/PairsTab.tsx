import { useMemo, useState } from 'react'
import { takeReply } from '../../app/edits'
import { count, coverageWords, fullLineup, uncapital, VERDICT_SHORT } from '../../app/language'
import { availableChampions, toProblem } from '../../domain/problem'
import { ROLES, type ChampionId } from '../../domain/types'
import { Engine } from '../../engine/engine'
import type { FourthResult, PairSummary } from '../../engine/types'
import { Button } from '../bits'
import { ChampionPicker } from '../ChampionPicker'
import type { NotesProps } from './Notes'

const PAGE = 12
const ORDER: PairSummary['verdict'][] = ['blocked-earlier', 'no-finish', 'uncovered', 'split', 'fails-either-way', 'check', 'not-checked', 'no-lineup', 'covered']

export function PairsTab(props: NotesProps) {
  const { data, analysis, view } = props
  const { plan, names, blocked } = data
  const layer = view.preview ? analysis?.previewed : analysis?.recorded
  const current = layer?.current
  if (!plan.line.fourth || blocked) {
    return (
      <div className="stack">
        <h2>Choose our fourth pick first.</h2>
        <p>Their pairs depend on what we leave for them.</p>
      </div>
    )
  }
  if (!current) return <div className="stack" aria-busy="true" />
  return (
    <>
      <PairList {...props} result={current} heading={`After ${names.of(current.fourth)}, ${uncapital(coverageWords(current, view.preview !== null))}.`} />
      <AnyPair {...props} />
    </>
  )
}

export function PairList({ data, view, dispatch, result, heading }: NotesProps & { result: FourthResult; heading: string }) {
  const { plan, names } = data
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(false)
  const pairs = useMemo(() => [...result.pairs].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict)), [result.pairs])
  const matching = query ? pairs.filter((pair) => pair.pair.some((id) => names.of(id).toLowerCase().includes(query.trim().toLowerCase()))) : pairs
  const visible = all ? matching : matching.slice(0, PAGE)
  const reply = plan.line.reply
  const moving = ROLES.filter((role) => plan.lanesChecked.includes(role))
  return (
    <div className="stack">
      <h2>{heading}</h2>
      {pairs.length > PAGE && (
        <label className="filter">
          <span className="field-label">Find a pair by champion</span>
          <input className="input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      )}
      {matching.length === 0 && <p>No pair includes a champion by that name.</p>}
      <ul className="lines">
        {visible.map((pair) => {
          const selected = reply !== null && pair.pair.every((id) => reply.includes(id))
          return (
            <li key={pair.pair.join('+')} data-verdict={pair.verdict} data-chosen={selected || undefined}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  dispatch({
                    type: 'edit',
                    label: `give them ${names.list(pair.pair)}`,
                    change: (p) => takeReply(p, pair.pair),
                    view: { tab: 'pair', lineup: null, notesOpen: false },
                  })
                }
              >
                <b>{names.list(pair.pair)}</b>
                <span>
                  {pair.verdict === 'covered' && pair.witness
                    ? `${view.preview ? 'Would have an answer: ' : ''}${fullLineup(pair.witness, names, answerRoles(pair, moving))}`
                    : VERDICT_SHORT[pair.verdict]}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {matching.length > PAGE && (
        <Button tone="text" onClick={() => setAll(!all)}>
          {all ? 'Show fewer pairs' : `Show all ${matching.length} pairs`}
        </Button>
      )}
    </div>
  )
}

/** The checked lanes plus wherever our last pick goes, so the answer is a complete finish. */
function answerRoles(pair: PairSummary, checked: readonly (typeof ROLES)[number][]) {
  const witness = pair.witness!
  return ROLES.filter((role) => checked.includes(role) || witness[role] === pair.witnessFifth || (role === 'mid' && checked.includes('top')) || (role === 'top' && checked.includes('mid')))
}

/** Tests two champions the coach names, whether or not anyone expects them. Availability only. */
function AnyPair({ data }: NotesProps) {
  const { plan, names } = data
  const fourth = plan.line.fourth!
  const [pair, setPair] = useState<[ChampionId | null, ChampionId | null]>([null, null])
  const free = useMemo(() => {
    const ids = new Set(availableChampions(plan))
    ids.delete(fourth)
    return plan.champions.filter((champion) => ids.has(champion.id))
  }, [plan, fourth])
  const [a, b] = pair.map((id) => (id && free.some((champion) => champion.id === id) ? id : null)) as typeof pair
  const result = useMemo(() => (a && b ? new Engine(toProblem(plan)).stressPair(fourth, [a, b]) : null), [plan, fourth, a, b])
  const slot = (index: 0 | 1, value: ChampionId | null, other: ChampionId | null) => (
    <div className="any-slot">
      {value ? (
        <p>
          <b>{names.of(value)}</b>
          <Button tone="text" onClick={() => setPair(index ? [a, null] : [null, b])}>
            Change
          </Button>
        </p>
      ) : (
        <ChampionPicker
          label={index ? 'Their second champion' : 'Their first champion'}
          champions={free}
          chosen={other ? [other] : []}
          onChoose={(id) => setPair(index ? [a, id] : [id, b])}
        />
      )}
    </div>
  )
  return (
    <details className="plain any-pair">
      <summary>Test a pair you don’t expect</summary>
      <p>Name any two champions still in the draft. This checks only whether we could still finish. It says nothing about lanes or practice.</p>
      <div className="any-slots">
        {slot(0, a, b)}
        {slot(1, b, a)}
      </div>
      {result && (
        <div role="status">
          <h3>
            {result.finishesBefore.length === 0
              ? 'We couldn’t finish this draft even before they picked.'
              : result.finishes.length === 0
                ? `They took ${names.list(result.taken)}. Nothing else finishes our draft.`
                : `We could still finish with ${names.list(result.finishes.map((f) => f.champion), 'or')}.`}
          </h3>
          {result.finishes.length > 0 && result.taken.length > 0 && <p>They took {names.list(result.taken)} from us, which leaves {count(result.finishes.length)}.</p>}
          {result.taken.length === 0 && result.finishesBefore.length > 0 && <p>Neither champion was one we needed.</p>}
          {!result.expected && <p>This pair is outside the champions you expect from them, so it isn’t counted in the totals above.</p>}
        </div>
      )}
    </details>
  )
}
