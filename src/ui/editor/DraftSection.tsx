import { useMemo } from 'react'
import { setInPool, settle } from '../../app/edits'
import { capital, lane } from '../../app/language'
import { Names } from '../../domain/names'
import { playerName, teamName } from '../../domain/plan'
import { usedEarlier } from '../../domain/problem'
import { ROLES, TEAMS, type Plan, type TeamId } from '../../domain/types'
import { Button } from '../bits'
import { FieldIssues, type EditorProps } from './Editor'
import { addChampion, PickList } from './PickList'

export function DraftSection({ plan, issues, edit }: EditorProps) {
  const marks = useMemo(
    () => new Map([...usedEarlier(plan)].map(([id, game]) => [id, `Used in game ${game}`])),
    [plan],
  )
  const names = useMemo(() => new Names(plan.champions), [plan.champions])
  const skipped = (team: TeamId) => plan.bans[team].filter((ban) => ban === null).length
  const setBans = (team: TeamId, bans: Plan['bans']['us']) => (p: Plan) =>
    settle({ ...p, bans: { ...p.bans, [team]: bans } })
  return (
    <div className="fields two">
      {TEAMS.map((team) => {
        const named = plan.bans[team].filter((ban) => ban !== null)
        const empty = skipped(team)
        const room = 5 - plan.bans[team].length
        const nulls = (n: number) => Array.from({ length: n }, () => null)
        return (
          <div key={team} className="team-column">
            <h3>{teamName(plan, team)}</h3>
            <div data-field={`bans.${team}`}>
              <PickList
                plan={plan}
                label={team === 'us' ? 'Our bans' : 'Their bans'}
                ids={named}
                max={5 - empty}
                marks={marks}
                onChange={(ids, added) =>
                  edit('change bans', (p) => setBans(team, [...ids, ...nulls(empty)])(addChampion(p, added)))
                }
              />
              <p className="skip">
                {empty > 0 && <span>{empty} skipped.</span>}
                {room > 0 && (
                  <Button
                    tone="text"
                    onClick={() => edit('skip a ban', setBans(team, [...named, ...nulls(empty + 1)]))}
                  >
                    Mark a ban as skipped
                  </Button>
                )}
                {empty > 0 && (
                  <Button
                    tone="text"
                    onClick={() => edit('restore a ban', setBans(team, [...named, ...nulls(empty - 1)]))}
                  >
                    Undo a skip
                  </Button>
                )}
              </p>
              <FieldIssues issues={issues} field={`bans.${team}`} />
            </div>
            <div data-field={`picks.${team}`}>
              <PickList
                plan={plan}
                label={team === 'us' ? 'Our first three picks' : 'Their first three picks'}
                ids={plan.picks[team]}
                max={3}
                marks={marks}
                onChange={(ids, added) =>
                  edit('change picks', (p) =>
                    settle({ ...addChampion(p, added), picks: { ...p.picks, [team]: ids } }),
                  )
                }
              />
              <FieldIssues
                issues={issues.filter((issue) => issue.section === 'draft')}
                field={`picks.${team}`}
              />
            </div>
            {plan.picks[team]
              .filter((id) => !ROLES.some((role) => plan.teams[team].players[role].pool.includes(id)))
              .map((id) => (
                <fieldset className="choice-field" key={id}>
                  <legend className="field-label">Who took {names.of(id)}?</legend>
                  <div className="choice taker">
                    {ROLES.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() =>
                          edit(`give ${names.of(id)} to ${playerName(plan, team, role)}`, (p) =>
                            setInPool(p, team, role, id, true),
                          )
                        }
                      >
                        {capital(lane(role))}
                      </button>
                    ))}
                  </div>
                </fieldset>
              ))}
          </div>
        )
      })}
    </div>
  )
}
