import { coverageWords, obstacleWords } from '../../app/language'
import type { FourthResult, Verdict } from '../../engine/types'
import type { NotesProps } from './Notes'
import { Joint } from '../bits'
import { tryFourth } from './PairTab'

export function FourthTab({ data, view, analysis, dispatch }: NotesProps) {
  const { plan, names } = data
  const layer = view.preview ? analysis?.previewed : analysis?.recorded
  if (!layer) return <div className="stack" aria-busy="true" />
  const { fourths } = layer
  const checked = plan.lanesChecked.length > 0
  const complete = fourths.length > 0 && fourths.every((entry) => entry.pairs.length > 0)
  const everyGap = complete && fourths.every((entry) => entry.certainGap)
  const holds = fourths.filter((entry) => entry.coversAll)
  return (
    <div className="stack">
      <h2>
        {fourths.length === 0
          ? 'Nobody on our team has a champion left to pick.'
          : !checked
            ? 'What each fourth pick leaves us'
            : everyGap
              ? 'Every fourth pick leaves a gap.'
              : holds.length
                ? `${names.list(holds.map((entry) => entry.fourth), 'or')} fourth ${view.preview ? 'would answer' : 'answers'} every pair you expect.`
                : 'What each fourth pick leaves open'}
      </h2>
      <ul className="fourths">
        {fourths.map((entry) => {
          const chosen = entry.fourth === plan.line.fourth
          const possible = entry.finishesBefore.length > 0 && entry.pairs.length > 0
          const drawn = checked && possible && entry.pairs.length <= DRAWN
          return (
            <li key={entry.fourth} data-chosen={chosen || undefined}>
              <button type="button" aria-pressed={chosen} onClick={() => dispatch(tryFourth(entry.fourth, names.of(entry.fourth)))}>
                <b>{names.of(entry.fourth)}</b>
                {drawn && (
                  <span className="fourth-joints" aria-hidden="true">
                    {[...entry.pairs].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict)).map((pair) => (
                      <Joint key={pair.pair.join('+')} status={pair.verdict === 'covered' ? 'prepared' : pair.verdict === 'check' ? 'unknown' : 'unprepared'} />
                    ))}
                  </span>
                )}
                <small>
                  {checked && possible ? <Described entry={entry} names={names} trial={view.preview !== null} /> : availability(entry, names)}
                </small>
              </button>
            </li>
          )
        })}
      </ul>
      {complete && checked && (
        <p className="quiet">Each fourth pick leaves them a different set of pairs, so compare what fails and not only the totals.</p>
      )}
    </div>
  )
}

const DRAWN = 12
const ORDER: Verdict[] = ['covered', 'check', 'split', 'uncovered', 'fails-either-way', 'no-finish', 'blocked-earlier', 'no-lineup', 'not-checked']

/** The same thing in words: how many pairs are covered, and which ones aren't. */
function Described({ entry, names, trial }: { entry: FourthResult; names: NotesProps['data']['names']; trial: boolean }) {
  const waiting = entry.pairs.filter((pair) => pair.verdict === 'check').length
  const failing = entry.pairs.filter((pair) => pair.verdict !== 'covered' && pair.verdict !== 'check')
  const gap = failing.length > 0 && failing.length <= 2 ? ` Open: ${failing.map((pair) => names.list(pair.pair)).join('; ')}.` : ''
  return (
    <>
      <strong>{coverageWords(entry, trial)}.</strong>
      {gap}
      {waiting > 0 && ` ${waiting} ${waiting === 1 ? 'needs' : 'need'} checking.`}
    </>
  )
}

function availability(entry: FourthResult, names: NotesProps['data']['names']): string {
  if (entry.finishesBefore.length === 0) return obstacleWords(entry, names)
  if (entry.pairs.length === 0) return `${coverageWords(entry)}.`
  return entry.noFinish === 0
    ? `We can still finish after any of their ${entry.pairs.length} pairs.`
    : `${entry.noFinish} of their ${entry.pairs.length} pairs ${entry.noFinish === 1 ? 'leaves' : 'leave'} us no last pick.`
}
