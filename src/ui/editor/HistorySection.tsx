import { settle } from '../../app/edits'
import { teamName } from '../../domain/plan'
import { TEAMS, type Plan } from '../../domain/types'
import { FieldIssues, type EditorProps } from './Editor'
import { addChampion, PickList } from './PickList'
import { Choice } from './SeriesSection'

export function HistorySection({ plan, issues, edit }: EditorProps) {
  const change = (index: number, update: (game: Plan['games'][number]) => Plan['games'][number]) => (p: Plan) =>
    settle({ ...p, games: p.games.map((game, i) => (i === index ? update(game) : game)) })
  return (
    <>
      {plan.games.map((game, index) => (
        <div className="game" key={index}>
          <div className="game-head">
            <h3>Game {index + 1}</h3>
            <Choice
              label="Won by"
              name={`winner-${index}`}
              value={game.winner}
              options={TEAMS.map((team) => [team, teamName(plan, team)] as const)}
              onChange={(winner) => edit(`change who won game ${index + 1}`, change(index, (g) => ({ ...g, winner })))}
            />
          </div>
          <div className="fields two">
            {TEAMS.map((team) => (
              <div key={team} data-field={`games.${index}.${team}`}>
                <PickList
                  plan={plan}
                  label={teamName(plan, team)}
                  ids={game.picks[team]}
                  context={`game ${index + 1}`}
                  max={5}
                  onChange={(ids, added) =>
                    edit(`change game ${index + 1}`, (p) => change(index, (g) => ({ ...g, picks: { ...g.picks, [team]: ids } }))(addChampion(p, added)))
                  }
                />
                <FieldIssues issues={issues} field={`games.${index}.${team}`} />
              </div>
            ))}
          </div>
          <FieldIssues issues={issues} field={`games.${index}`} />
        </div>
      ))}
    </>
  )
}
