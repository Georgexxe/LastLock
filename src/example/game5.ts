import { CATALOG } from '../domain/catalog'
import { championId } from '../domain/names'
import type { MatchupRecord, Plan, PreviousGame, Role, Team, TeamId } from '../domain/types'

/**
 * The practice example behind "Try Game 5". Both teams, every player and every practice note are made up. It is an
 * ordinary plan: it goes through the same validation and the same engine as a coach's own file.
 */
const ids = (names: string): string[] => names.split(', ').map(championId)

const game = (winner: TeamId, us: string, them: string): PreviousGame => ({
  winner,
  picks: { us: ids(us), them: ids(them) },
})

const team = (name: string, slug: string, players: Record<Role, [string, string]>): Team => ({
  name,
  pins: {},
  players: Object.fromEntries(
    Object.entries(players).map(([role, [player, pool]]) => [
      role,
      { id: `${slug}-${role}`, name: player, pool: ids(pool) },
    ]),
  ) as Team['players'],
})

const record = (ours: string, theirs: string, prepared: boolean, note: string): MatchupRecord => ({
  role: 'top',
  playerId: 'saltmarsh-top',
  ours: championId(ours),
  theirs: championId(theirs),
  status: prepared ? 'prepared' : 'unprepared',
  note,
})

export function game5(): Plan {
  return {
    schemaVersion: 2,
    title: 'Game 5 practice example',
    kind: 'series',
    ruleset: 'hard-fearless',
    champions: CATALOG.map((champion) => ({ ...champion })),
    bestOf: 5,
    games: [
      game('us', 'Aatrox, Vi, Ahri, Jinx, Thresh', 'Camille, Sejuani, Azir, Kai’Sa, Nautilus'),
      game('them', 'Jax, Xin Zhao, Syndra, Ezreal, Karma', 'Gnar, Maokai, Viktor, Xayah, Rakan'),
      game('them', 'Rumble, Nocturne, Hwei, Varus, Braum', 'Sion, Wukong, LeBlanc, Ashe, Renata Glasc'),
      game('us', 'Ambessa, Jarvan IV, Galio, Corki, Alistar', 'Kennen, Viego, Yone, Sivir, Milio'),
    ],
    firstPick: 'them',
    ourSide: 'red',
    bans: {
      us: ids('Yunara, Rell, Akali, Rek’Sai, Gwen'),
      them: ids('Mel, Poppy, Bard, Cassiopeia, Zyra'),
    },
    picks: { us: ids('Skarner, Miss Fortune, Leona'), them: ids('Lee Sin, Zeri, Lulu') },
    teams: {
      us: team('Saltmarsh', 'saltmarsh', {
        top: ['Marlow', 'Renekton, Ornn, K’Sante'],
        jungle: ['Tansy', 'Skarner'],
        mid: ['Idris', 'Orianna, Gragas'],
        bot: ['Quill', 'Miss Fortune'],
        support: ['Bram', 'Leona'],
      }),
      them: team('Quarry Hill', 'quarry-hill', {
        top: ['Cato', 'Gragas, Aurora, Renekton'],
        jungle: ['Wren', 'Lee Sin'],
        mid: ['Soren', 'Gragas, Aurora, Taliyah'],
        bot: ['Hale', 'Zeri'],
        support: ['Juno', 'Lulu'],
      }),
    },
    openRoles: { us: ['top', 'mid'], them: ['top', 'mid'] },
    lanesChecked: ['top'],
    matchups: [
      record('Renekton', 'Gragas', true, 'Marlow has played this in scrims and is happy to lock it.'),
      record('Renekton', 'Aurora', false, 'Not played yet. Marlow asked for time on it.'),
      record('Ornn', 'Gragas', false, 'Tried once and left it there.'),
      record('Ornn', 'Aurora', true, 'Played last week. Marlow is comfortable.'),
      record('Ornn', 'Renekton', true, 'Marlow has played this all season.'),
      record('K’Sante', 'Gragas', true, 'Played in the last two scrim blocks.'),
      record('K’Sante', 'Aurora', false, 'Not played yet.'),
      record('K’Sante', 'Renekton', true, 'Marlow has played this all season.'),
    ],
    shortlist: [],
    drills: [],
    line: { fourth: championId('Orianna'), reply: ['gragas', 'aurora'], fifth: null },
    coachNote: '',
    source: { kind: 'example', label: 'Practice example with made-up teams' },
  }
}
