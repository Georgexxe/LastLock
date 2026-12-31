import { useMemo } from 'react'
import { setInPool, withPlayer } from '../../app/edits'
import { capital, lane } from '../../app/language'
import { playerName, teamName } from '../../domain/plan'
import { usedEarlier } from '../../domain/problem'
import { ROLES, TEAMS, type ChampionId, type Plan, type Role, type TeamId } from '../../domain/types'
import { ChampionPicker } from '../ChampionPicker'
import type { NotesProps } from './Notes'

/** Quick edits to who can play what, made without leaving the rehearsal. */
export function PlayersTab({ data, dispatch }: NotesProps) {
  const { plan, names } = data
  const gone = useMemo(() => goneReasons(plan), [plan])
  const roles = (team: TeamId): Role[] =>
    plan.kind === 'quick' ? ROLES.filter((role) => plan.openRoles[team].includes(role)) : [...ROLES]
  const settled = (team: TeamId, role: Role) =>
    plan.kind === 'series' && plan.teams[team].players[role].pool.every((champion) => plan.picks[team].includes(champion))
  return (
    <div className="stack players">
      {TEAMS.map((team) => (
        <section key={team}>
          <h2>{team === 'us' ? 'Who can play what' : `What you expect from ${teamName(plan, 'them')}`}</h2>
          {team === 'us' && <p className="quiet">Untick a champion a player can’t play. Everything updates at once, and you can undo it.</p>}
          {roles(team).filter((role) => !settled(team, role)).map((role) => {
            const { pool } = plan.teams[team].players[role]
            const player = playerName(plan, team, role)
            return (
              <fieldset key={role} className="pool">
                <legend>
                  {capital(lane(role))} <span>{plan.teams[team].players[role].name}</span>
                </legend>
                <div className="ticks">
                  {offered(plan, team, role).map((champion) => (
                    <label key={champion} data-picked={plan.picks[team].includes(champion) || undefined}>
                      <input
                        type="checkbox"
                        checked={pool.includes(champion)}
                        onChange={(event) =>
                          dispatch({
                            type: 'edit',
                            label: `${event.target.checked ? 'give' : 'take'} ${names.of(champion)} ${event.target.checked ? 'to' : 'from'} ${player}`,
                            change: (p) => setInPool(p, team, role, champion, !pool.includes(champion)),
                          })
                        }
                      />
                      <span>{names.of(champion)}</span>
                      {gone.has(champion) && <small>{gone.get(champion)}</small>}
                    </label>
                  ))}
                </div>
                <ChampionPicker
                  label={`Add a champion for ${player}`}
                  hideLabel
                  placeholder="Add a champion"
                  champions={plan.champions}
                  chosen={pool}
                  blocked={gone}
                  onChoose={(champion) =>
                    dispatch({ type: 'edit', label: `give ${names.of(champion)} to ${player}`, change: (p) => setInPool(p, team, role, champion, true) })
                  }
                />
              </fieldset>
            )
          })}
          {roles(team).some((role) => settled(team, role)) && (
            <p className="quiet">
              {roles(team).filter((role) => settled(team, role)).map((role) => `${capital(lane(role))} is settled on ${names.list(plan.teams[team].players[role].pool)}.`).join(' ')}
            </p>
          )}
        </section>
      ))}
    </div>
  )
}

/** Recently unticked champions stay visible, so a coach can tick them again without searching. */
const memory = new Map<string, ChampionId[]>()
function offered(plan: Plan, team: TeamId, role: Role): ChampionId[] {
  const player = plan.teams[team].players[role]
  const seen = memory.get(player.id) ?? []
  const all = [...seen.filter((id) => plan.champions.some((champion) => champion.id === id)), ...player.pool.filter((id) => !seen.includes(id))]
  memory.set(player.id, all)
  return all
}

export function goneReasons(plan: Plan): Map<ChampionId, string> {
  const reasons = new Map<ChampionId, string>()
  for (const [champion, game] of usedEarlier(plan)) reasons.set(champion, `Used in game ${game}`)
  for (const ban of [...plan.bans.us, ...plan.bans.them]) if (ban && !reasons.has(ban)) reasons.set(ban, 'Banned')
  for (const team of TEAMS) for (const pick of plan.picks[team]) if (!reasons.has(pick)) reasons.set(pick, `Picked by ${team === 'us' ? 'us' : 'them'}`)
  return reasons
}

export { withPlayer }
