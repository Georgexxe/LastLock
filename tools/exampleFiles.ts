import { matchupsCsv, poolsCsv } from '../src/data/importFile'
import { writePlan } from '../src/data/parsePlan'
import { championId } from '../src/domain/names'
import { emptyPlan } from '../src/domain/plan'
import type { MatchupStatus, Plan } from '../src/domain/types'
import { game5 } from '../src/example/game5'
import { scoutingFiles } from '../src/example/scouting'

/**
 * A second made-up plan that shares nothing with Game 5: no team or player names, different champions, the jungle and
 * mid slots still open, and the mid lane checked. One matchup is unrecorded on purpose.
 */
export function scrimPlan(): Plan {
  const plan = emptyPlan('quick')
  const ids = (names: string) => names.split(', ').map(championId)
  plan.title = 'Thursday scrim plan'
  plan.openRoles = { us: ['jungle', 'mid'], them: ['jungle', 'mid'] }
  plan.lanesChecked = ['mid']
  plan.teams.us.players.jungle.pool = ids('Sejuani, Vi')
  plan.teams.us.players.mid.pool = ids('Ahri, Syndra, Viktor')
  plan.teams.them.players.jungle.pool = ids('Sylas, Ekko, Nidalee')
  plan.teams.them.players.mid.pool = ids('Sylas, Ekko, Azir')
  for (const [side, team] of [['ours', 'us'], ['theirs', 'them']] as const) {
    for (const [role, player] of Object.entries(plan.teams[team].players)) player.id = `${side}-${role}`
  }
  const record = (ours: string, theirs: string, status: MatchupStatus, note = '') =>
    plan.matchups.push({ role: 'mid', playerId: 'ours-mid', ours: championId(ours), theirs: championId(theirs), status, note })
  record('Ahri', 'Sylas', 'prepared', 'Good in the last block.')
  record('Ahri', 'Ekko', 'unprepared', 'Lost lane twice. Needs another look.')
  record('Ahri', 'Azir', 'prepared')
  record('Syndra', 'Sylas', 'unprepared')
  record('Syndra', 'Ekko', 'prepared', 'Comfortable.')
  record('Syndra', 'Azir', 'prepared')
  record('Viktor', 'Sylas', 'prepared')
  record('Viktor', 'Azir', 'unprepared')
  plan.line = { fourth: 'sejuani', reply: ['sylas', 'ekko'], fifth: null }
  return plan
}

export const exampleFiles = (): Record<string, string> => ({
  'game-5.json': writePlan(game5()),
  'game-5-players.csv': poolsCsv(game5()),
  'game-5-matchups.csv': matchupsCsv(game5()),
  'thursday-scrim.json': writePlan(scrimPlan()),
  ...Object.fromEntries(scoutingFiles().map(({ name, text }) => [name, text])),
})
