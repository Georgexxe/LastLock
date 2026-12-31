import { useState } from 'react'
import { findRecord, setMatchup } from '../../app/edits'
import { capital, lane, matchupWords, plural } from '../../app/language'
import { checkableRoles, laneChampions, laneMatchups } from '../../app/steps'
import { STATUS_WORDS } from '../../data/importFile'
import type { Names } from '../../domain/names'
import { playerName } from '../../domain/plan'
import { MATCHUP_STATUSES, matchupKey, ROLES, type Matchup, type MatchupStatus, type Role } from '../../domain/types'
import { Button, Status } from '../bits'
import { FieldIssues, type EditorProps } from './Editor'

interface Props extends EditorProps {
  role: Role
  names: Names
  /** The matchup drawn on the board. */
  shown: Matchup | null
  onShow: (matchup: Matchup) => void
}

/** One lane: whether it is checked, and how ready our player is for each champion they could meet there. */
export function LanePanel({ plan, issues, edit, role, names, shown, onShow }: Props) {
  // The coach picks a word once and then marks matchups with it, the way they would with a pen.
  const [pen, setPen] = useState<MatchupStatus>('prepared')
  const possible = checkableRoles(plan).includes(role)
  const checked = plan.lanesChecked.includes(role)
  const { ours, theirs } = laneChampions(plan, role)
  const cells = laneMatchups(plan, role)
  const status = new Map(cells.map((cell) => [matchupKey(cell), cell.status]))
  const player = playerName(plan, 'us', role)

  const mark = (group: readonly Matchup[]) => {
    const change = group.filter((cell) => status.get(matchupKey(cell)) !== pen)
    onShow(group[0]!)
    if (change.length === 0) return
    const what = change.length === 1 ? matchupWords(change[0]!, names) : plural(change.length, 'matchup')
    edit(`mark ${what} ${STATUS_WORDS[pen].toLowerCase()}`, (p) => change.reduce((next, cell) => setMatchup(next, cell, pen), p))
  }
  const setChecked = (value: boolean) =>
    edit('change the lanes to check', (p) => ({ ...p, lanesChecked: ROLES.filter((other) => (other === role ? value : p.lanesChecked.includes(other))) }))

  if (!possible && !checked) {
    return (
      <div className="stack">
        <h2>{capital(lane(role))} is settled for one team.</h2>
        <p>Only a lane that both teams still have open can be checked here.</p>
      </div>
    )
  }
  if (!ours.length || !theirs.length) {
    return (
      <div className="stack">
        <h2>Nothing to compare here yet.</h2>
        <p>Add champions for both {lane(role)} players, and their matchups appear here.</p>
        <LaneTick role={role} checked={checked} onChange={setChecked} />
      </div>
    )
  }
  return (
    <div className="stack">
      <h2>How ready is {player}?</h2>
      <LaneTick role={role} checked={checked} onChange={setChecked} />
      <fieldset className="pen">
        <legend className="field-label">Choose a word, then mark the matchups it fits</legend>
        <div className="choice">
          {MATCHUP_STATUSES.map((value) => (
            <label key={value}>
              <input type="radio" name={`pen-${role}`} checked={pen === value} onChange={() => setPen(value)} />
              <span>{STATUS_WORDS[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid-scroll" tabIndex={0} role="group" aria-label={`${capital(lane(role))} matchups`}>
        <table className="grid">
          <thead>
            <tr>
              <td />
              {theirs.map((b) => (
                <th scope="col" key={b}>
                  <button type="button" onClick={() => mark(cells.filter((cell) => cell.theirs === b))} aria-label={`Mark every matchup against ${names.of(b)} ${STATUS_WORDS[pen].toLowerCase()}`}>
                    against {names.of(b)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ours.map((a) => (
              <tr key={a}>
                <th scope="row">
                  <button type="button" onClick={() => mark(cells.filter((cell) => cell.ours === a))} aria-label={`Mark every ${names.of(a)} matchup ${STATUS_WORDS[pen].toLowerCase()}`}>
                    {names.of(a)}
                  </button>
                </th>
                {theirs.map((b) => {
                  if (a === b) return <td key={b} className="grid-none">Same champion</td>
                  const matchup: Matchup = { role, ours: a, theirs: b }
                  const value = status.get(matchupKey(matchup))!
                  const here = shown !== null && matchupKey(shown) === matchupKey(matchup)
                  return (
                    <td key={b} data-here={here || undefined}>
                      <button
                        type="button"
                        aria-label={`${names.of(a)} against ${names.of(b)}, ${STATUS_WORDS[value]}. Mark ${STATUS_WORDS[pen].toLowerCase()}`}
                        onClick={() => mark([matchup])}
                        onFocus={() => onShow(matchup)}
                      >
                        <Status status={value} />
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cells.length > 1 && (
        <Button tone="text" onClick={() => mark(cells)}>Mark all {cells.length} {STATUS_WORDS[pen].toLowerCase()}</Button>
      )}
      {shown && shown.role === role && status.has(matchupKey(shown)) && <NoteField key={matchupKey(shown)} plan={plan} edit={edit} matchup={shown} status={status.get(matchupKey(shown))!} title={matchupWords(shown, names)} />}
      <FieldIssues issues={issues} field="lanes" />
      <FieldIssues issues={issues} field="matchups" />
    </div>
  )
}

function LaneTick({ role, checked, onChange }: { role: Role; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="tick lane-tick">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>Check {lane(role)} when we rehearse</span>
    </label>
  )
}

function NoteField({ plan, edit, matchup, status, title }: { plan: EditorProps['plan']; edit: EditorProps['edit']; matchup: Matchup; status: MatchupStatus; title: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const saved = findRecord(plan, matchup)?.note ?? ''
  return (
    <label className="note">
      <span className="field-label">Note about {title}</span>
      <input
        className="input"
        type="text"
        maxLength={300}
        placeholder="What did the player say?"
        value={draft ?? saved}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        onBlur={() => {
          if (draft !== null && draft.trim() !== saved) edit('change a note', (p) => setMatchup(p, matchup, status, draft.trim()))
          setDraft(null)
        }}
      />
    </label>
  )
}
