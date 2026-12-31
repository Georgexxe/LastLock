import { CATALOG } from '../domain/catalog'
import { championId } from '../domain/names'

/**
 * Made-up match files, in the shape of the hackathon's starter data. The teams, players, dates and results are
 * invented. They let a coach see how scouting works without a licence for real files.
 */
const ROLES = 5
const QUARRY_HILL = ['Cato', 'Wren', 'Soren', 'Hale', 'Juno']
const OTHERS: Record<string, string[]> = {
  Fernside: ['Perrin', 'Ash', 'Linnet', 'Corin', 'Vale'],
  Ironbark: ['Rook', 'Sable', 'Teal', 'Moss', 'Dune'],
  'Low Tide': ['Finch', 'Reed', 'Isla', 'Brack', 'Shoal'],
}

const SERIES: { against: string; day: string; games: string[] }[] = [
  { against: 'Fernside', day: '2026-10-10', games: [
    'Gragas, Lee Sin, Taliyah, Zeri, Lulu',
    'Renekton, Sejuani, Aurora, Jinx, Nautilus',
    'Gnar, Viego, Azir, Kai’Sa, Rakan',
  ] },
  { against: 'Ironbark', day: '2026-10-24', games: [
    'Aurora, Lee Sin, Gragas, Zeri, Lulu',
    'Renekton, Vi, Taliyah, Ashe, Braum',
    'Rumble, Xin Zhao, Ahri, Varus, Thresh',
    'Sion, Maokai, Syndra, Xayah, Milio',
  ] },
  { against: 'Low Tide', day: '2026-11-07', games: [
    'Gragas, Viego, Aurora, Zeri, Nautilus',
    'Renekton, Lee Sin, Taliyah, Jinx, Lulu',
  ] },
  { against: 'Fernside', day: '2026-11-21', games: [
    'Aurora, Sejuani, Taliyah, Kai’Sa, Rakan',
    'Gnar, Lee Sin, Gragas, Ashe, Lulu',
    'Renekton, Vi, Azir, Zeri, Thresh',
  ] },
]

const GAME_HEADER = 'title,series_id,game_id,game_number,map,patch,started_at,finished,winner_team_id,team1_id,team1_name,team1_side,team1_score,team2_id,team2_name,team2_side,team2_score,session,session_valid'
const ROSTER_HEADER = 'title,series_id,game_id,game_number,team_id,team_name,side,player_id,player_name,character_id,character_name,participation_status,session'

export function scoutingFiles(): { name: string; text: string }[] {
  const games = [GAME_HEADER]
  const rosters = [ROSTER_HEADER]
  const teamId = (name: string) => `made-up-${championId(name)}`
  SERIES.forEach((series, s) => {
    const used = new Set(series.games.flatMap((game) => game.split(', ').map(championId)))
    // Hard Fearless: nobody in a series repeats a champion, so the other team takes what is left.
    const rest = CATALOG.filter((champion) => !used.has(champion.id)).filter((_, i) => i % 3 === s % 3)
    series.games.forEach((game, g) => {
      const id = `made-up-${s + 1}`
      const number = g + 1
      const at = `${series.day}T${String(14 + g).padStart(2, '0')}:00:00Z`
      const sides = [['Quarry Hill', QUARRY_HILL, game.split(', ')], [series.against, OTHERS[series.against]!, rest.slice(g * ROLES, g * ROLES + ROLES).map((c) => c.label)]] as const
      const row = (session: string, valid: string) =>
        ['lol', id, `${id}-${number}`, number, 'rift', '26.20', at, 'true', teamId(sides[g % 2]![0]), teamId('Quarry Hill'), 'Quarry Hill', 'blue', 0, teamId(series.against), series.against, 'red', 0, session, valid].join(',')
      games.push(row('1', 'true'))
      // One feed was restarted. Its second copy is marked invalid and has to be left out, not counted twice.
      if (s === 2 && g === 0) games.push(row('2', 'false'))
      sides.forEach(([team, players, champions], side) =>
        players.forEach((player, i) =>
          rosters.push(['lol', id, `${id}-${number}`, number, teamId(team), team, side ? 'red' : 'blue', `${teamId(team)}-${i + 1}`, player, championId(champions[i]!), champions[i]!, 'played', '1'].join(','))))
    })
  })
  return [
    { name: 'made-up-games.csv', text: `${games.join('\n')}\n` },
    { name: 'made-up-rosters.csv', text: `${rosters.join('\n')}\n` },
  ]
}
