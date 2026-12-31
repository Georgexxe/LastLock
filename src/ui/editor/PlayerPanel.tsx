import { useMemo } from 'react'
import { setPin, settle, withPlayer } from '../../app/edits'
import { capital, lane } from '../../app/language'
import type { Names } from '../../domain/names'
import { newPlayerId, playerName, teamName } from '../../domain/plan'
import { ROLES, TEAMS, type ChampionId, type Plan, type Role, type TeamId } from '../../domain/types'
import { Button } from '../bits'
import { goneReasons } from '../notes/PlayersTab'
import { FieldIssues, type EditorProps } from './Editor'
import { addChampion, PickList } from './PickList'

/** One player: their name, and every champion they could be given in this draft. */
export function PlayerPanel({ plan, issues, edit, team, role, names }: EditorProps & { team: TeamId; role: Role; names: Names }) {
  const player = plan.teams[team].players[role]
  const marks = useMemo(() => {
    const reasons = goneReasons(plan)
    for (const pick of plan.picks[team]) if (player.pool.includes(pick)) reasons.set(pick, 'Already picked')
    for (const id of player.pool) {
      if (reasons.has(id)) continue
      const also = ROLES.filter((other) => other !== role && plan.teams[team].players[other].pool.includes(id))
      if (also.length) reasons.set(id, `${capital(also.map((other) => playerName(plan, team, other)).join(' and '))} too`)
    }
    return reasons as ReadonlyMap<ChampionId, string>
  }, [plan, team, role, player.pool])
  const movable = plan.picks[team].filter((id) => player.pool.includes(id) && ROLES.some((other) => other !== role && plan.teams[team].players[other].pool.includes(id)))
  const pinnedHere = Object.entries(plan.teams[team].pins).filter(([, home]) => home === role).map(([id]) => id)
  const hasRecords = team === 'us' && plan.matchups.some((m) => m.role === role && m.playerId === player.id)
  return (
    <div className="stack player-panel" data-field={`pool.${team}.${role}`}>
      <h2>{player.name ? `${player.name}, ${lane(role)}` : capital(playerName(plan, team, role))}</h2>
      <p className="quiet">
        {team === 'us' ? 'Add the champions this player can play. ' : 'Add the champions you expect this opponent to play. '}
        {plan.kind === 'quick'
          ? 'Only include champions still available. Then select the next player on the board.'
          : 'Include the one they have already picked, if there is one.'}
      </p>
      <PickList
        plan={plan}
        label={team === 'us' ? 'Champions this player can play' : 'Champions you expect this player to pick'}
        context={playerName(plan, team, role)}
        ids={player.pool}
        max={80}
        marks={marks}
        onChange={(pool, added) => edit('change a champion list', (p) => settle(withPlayer(addChampion(p, added), team, role, { pool })))}
      />
      {[...new Set([...movable, ...pinnedHere])].map((id) => {
        const pinned = plan.teams[team].pins[id] === role
        return (
          <label className="tick" key={id}>
            <input type="checkbox" checked={pinned} onChange={() => edit(`${pinned ? 'release' : 'fix'} ${names.of(id)}`, (p) => setPin(p, team, id, pinned ? null : role))} />
            <span>{names.of(id)} is definitely {lane(role)}</span>
          </label>
        )
      })}
      <FieldIssues issues={issues} field={`pool.${team}.${role}`} />
      <label className="player-name">
        <span className="field-label">Player’s name (optional)</span>
        <input
          className="input"
          type="text"
          maxLength={40}
          aria-label={`${capital(lane(role))} player on ${teamName(plan, team)}`}
          value={player.name}
          onChange={(event) => edit('rename a player', (p) => withPlayer(p, team, role, { name: event.target.value }))}
        />
      </label>
      {hasRecords && (
        <Button tone="text" onClick={() => edit('put in a substitute', (p) => settle(withPlayer(p, team, role, { id: newPlayerId(team, role), name: '', pool: [] })))}>
          Put in a substitute
        </Button>
      )}
    </div>
  )
}

/** For a quick rehearsal: which two roles each team still has to fill. */
export function OpenPanel({ plan, issues, edit }: EditorProps) {
  return (
    <div className="stack">
      <h2>Which roles are still open?</h2>
      <p className="quiet">Each team has two picks left. Choose the two roles they are for.</p>
      {TEAMS.map((team) => (
        <div className="open-team" key={team}>
          <fieldset className="choice-field" data-field={`open.${team}`}>
            <legend className="field-label">{team === 'us' ? 'Which two of our roles are still open?' : 'Which two of their roles are still open?'}</legend>
            <div className="choice">
              {ROLES.map((role) => (
                <label key={role}>
                  <input type="checkbox" checked={plan.openRoles[team].includes(role)} onChange={(event) => edit('change the open roles', (p) => toggleOpen(p, team, role, event.target.checked))} />
                  <span>{capital(lane(role))}</span>
                </label>
              ))}
            </div>
            <FieldIssues issues={issues} field={`open.${team}`} />
          </fieldset>
          <label>
            <span className="field-label">{team === 'us' ? 'Our team' : 'Their team'}</span>
            <input className="input" type="text" maxLength={40} placeholder="Name, optional" value={plan.teams[team].name} onChange={(event) => edit('rename a team', (p) => ({ ...p, teams: { ...p.teams, [team]: { ...p.teams[team], name: event.target.value } } }))} />
          </label>
        </div>
      ))}
    </div>
  )
}

function toggleOpen(plan: Plan, team: TeamId, role: Role, open: boolean): Plan {
  const roles = ROLES.filter((candidate) => (candidate === role ? open : plan.openRoles[team].includes(candidate)))
  return settle({ ...plan, openRoles: { ...plan.openRoles, [team]: roles } })
}
