import { switchSeats } from '../../app/edits'
import { teamName } from '../../domain/plan'
import { TEAMS, type Plan } from '../../domain/types'
import { Button } from '../bits'
import { FieldIssues, type EditorProps } from './Editor'

export function Choice<T extends string | number>({ label, name, value, options, onChange }: {
  label: string
  name: string
  value: T | null
  options: readonly (readonly [T, string])[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="choice-field">
      <legend className="field-label">{label}</legend>
      <div className="choice">
        {options.map(([option, text]) => (
          <label key={option}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function SeriesSection({ plan, issues, edit }: EditorProps) {
  const setGame = (game: number) =>
    edit(`set this to game ${game}`, (p) => ({
      ...p,
      games: Array.from({ length: game - 1 }, (_, i) => p.games[i] ?? { winner: i % 2 ? 'them' : 'us', picks: { us: [], them: [] } }) as Plan['games'],
    }))
  return (
    <>
      <div className="fields two">
        {TEAMS.map((team) => (
          <label key={team}>
            <span className="field-label">{team === 'us' ? 'Our team' : 'Their team'}</span>
            <input
              className="input"
              type="text"
              maxLength={40}
              value={plan.teams[team].name}
              onChange={(event) => edit('rename a team', (p) => ({ ...p, teams: { ...p.teams, [team]: { ...p.teams[team], name: event.target.value } } }))}
            />
          </label>
        ))}
      </div>
      <div className="fields">
        <Choice label="Length of the series" name="best-of" value={plan.bestOf} options={[[3, 'Best of three'], [5, 'Best of five']]} onChange={(bestOf) => edit('change the series length', (p) => ({ ...p, bestOf }))} />
        <Choice
          label="Which game are you rehearsing?"
          name="game"
          value={plan.games.length + 1}
          options={Array.from({ length: plan.bestOf }, (_, i) => [i + 1, String(i + 1)] as const)}
          onChange={setGame}
        />
        <Choice label="Who picks last?" name="first-pick" value={plan.firstPick} options={[['them', 'We do'], ['us', 'They do']]} onChange={(firstPick) => edit('change the pick order', (p) => ({ ...p, firstPick }))} />
        <Choice label="Our side of the map (optional)" name="side" value={plan.ourSide} options={[['blue', 'Blue'], ['red', 'Red']]} onChange={(ourSide) => edit('change the map side', (p) => ({ ...p, ourSide }))} />
      </div>
      <FieldIssues issues={issues} field="games" />
      {plan.firstPick === 'us' && (
        <div className="notice">
          <p>
            LastLock rehearses the team that picks last. Switch seats to plan as {teamName(plan, 'them')}: teams, picks, bans and
            players change places. Practised matchups are cleared, because they belong to {teamName(plan, 'us')}.
          </p>
          <Button onClick={() => edit('switch seats', switchSeats)}>Switch seats</Button>
        </div>
      )}
    </>
  )
}
