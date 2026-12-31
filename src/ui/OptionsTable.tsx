import { useState } from 'react'
import { capital, lane, lineupWords } from '../app/language'
import { STATUS_WORDS } from '../data/importFile'
import type { Names } from '../domain/names'
import { matchupKey, ROLES, type Matchup, type Plan, type Role } from '../domain/types'
import type { OurAnswer, PairResult } from '../engine/types'
import { Button, Status } from './bits'
import { laneKey } from './Rehearse'

const COLUMNS = 3
const ROWS = 6

interface Props {
  plan: Plan
  names: Names
  result: PairResult
  answer: OurAnswer | null
  lineupIndex: number
  /** Whether the practice columns are showing. */
  open: boolean
  trial: Matchup | null
  /** Left out when the pick is already locked. The rows can then be read and not chosen. */
  onChoose?: (option: OurAnswer, from: DOMRect | null, lineup?: number) => void
  onLineup: (key: string) => void
}

/** Our options as rows and their possible lineups as columns. It is the choice first, and then the reason. */
export function OptionsTable({ plan, names, result, answer, lineupIndex, open: wanted, trial, onChoose, onLineup }: Props) {
  const [page, setPage] = useState(0)
  const [allRows, setAllRows] = useState(false)
  const open = wanted && plan.lanesChecked.length > 0
  const pages = Math.ceil(result.lineups.length / COLUMNS)
  const current = Math.min(page, pages - 1)
  const columns = result.lineups.map((entry, index) => ({ entry, index })).slice(current * COLUMNS, current * COLUMNS + COLUMNS)
  const rows = allRows ? result.answers : result.answers.filter((option, index) => index < ROWS || option === answer)
  const repeated = new Set(result.answers.map((a) => a.fifth).filter((fifth, i, all) => all.indexOf(fifth) !== i))
  const oneLane = plan.lanesChecked.length === 1
  const landing = new Set(result.answers.map(homeOf))
  const trialKey = trial ? matchupKey(trial) : null
  return (
    <>
      <div className="evidence-wrap">
        <table className="evidence" data-open={open || undefined} data-locked={!onChoose || undefined}>
          <caption className="visually-hidden">Our possible last picks against each lineup they could show</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Our pick</span>
              </th>
              {open &&
                columns.map(({ entry, index }) => (
                  <th scope="col" key={laneKey(entry.lanes)} aria-current={index === lineupIndex || undefined}>
                    <button type="button" onClick={() => onLineup(laneKey(entry.lanes))}>
                      {oneLane ? `${names.of(entry.lanes[plan.lanesChecked[0]!]!)} ${lane(plan.lanesChecked[0]!)}` : lineupWords(entry.lanes, names)}
                    </button>
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((option) => {
              const chosen = option === answer
              const label = (
                <>
                  <b>{names.of(option.fifth)}</b>
                  {(repeated.has(option.fifth) || landing.size > 1) && <small>{ourPlacement(option, names)}</small>}
                </>
              )
              return (
                <tr key={`${option.fifth}:${laneKey(option.lanes)}`} data-chosen={chosen || undefined}>
                  <th scope="row">
                    {onChoose ? (
                      <button type="button" className="option" aria-pressed={chosen} onClick={(event) => onChoose(option, event.currentTarget.querySelector('b')!.getBoundingClientRect())}>
                        {label}
                      </button>
                    ) : (
                      <div className="option">{label}</div>
                    )}
                  </th>
                  {open &&
                    columns.map(({ entry, index }) => {
                      const cell = option.cells[index]!
                      const trying = trialKey !== null && cell.status === 'prepared' && plan.lanesChecked.some((role) =>
                        matchupKey({ role, ours: option.lanes[role]!, theirs: entry.lanes[role]! }) === trialKey)
                      return (
                        <td key={laneKey(entry.lanes)} data-status={cell.status} data-here={(chosen && index === lineupIndex) || undefined}>
                          {onChoose ? (
                            <button
                              type="button"
                              aria-label={`${names.of(option.fifth)} against ${lineupWords(entry.lanes, names)}: ${trying ? 'practised in this trial' : STATUS_WORDS[cell.status]}. Show on the board and edit`}
                              onClick={() => onChoose(option, null, index)}
                            >
                              <Status status={cell.status} trial={trying} />
                            </button>
                          ) : (
                            <Status status={cell.status} trial={trying} />
                          )}
                        </td>
                      )
                    })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {((pages > 1 && open) || result.answers.length > ROWS) && (
        <div className="pager">
          {pages > 1 && open && (
            <p>
              Their lineups {current * COLUMNS + 1} to {Math.min(result.lineups.length, (current + 1) * COLUMNS)} of {result.lineups.length}
              <Button tone="text" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
              <Button tone="text" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
            </p>
          )}
          {result.answers.length > ROWS && (
            <Button tone="text" onClick={() => setAllRows(!allRows)}>
              {allRows ? 'Show fewer of our options' : `Show all ${result.answers.length} of our options`}
            </Button>
          )}
        </div>
      )}
    </>
  )
}

/** The role our last pick takes in this arrangement. */
export const homeOf = (option: OurAnswer): Role => ROLES.find((role) => option.assignments[0]![role] === option.fifth)!

export const ourPlacement = (option: OurAnswer, names: Names): string => {
  const assignment = option.assignments[0]!
  const others = (Object.keys(option.lanes) as Role[]).filter((role) => assignment[role] !== option.fifth)
  const home = homeOf(option)
  return [capital(lane(home)), ...others.map((role) => `with ${names.of(assignment[role])} ${lane(role)}`)].join(', ')
}
