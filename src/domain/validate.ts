import { Roster } from '../engine/roster'
import { Names, joinWords } from './names'
import { gameNumber, playerName, ROLE_LABELS, seriesScore, teamName } from './plan'
import { toProblem, usedEarlier } from './problem'
import { recordKey, ROLES, TEAMS, type ChampionId, type Plan } from './types'

export type Section = 'series' | 'history' | 'draft' | 'players' | 'lanes'

export interface Issue {
  section: Section
  /** Identifies the control that needs attention, for example `picks.us` or `pool.them.mid`. */
  field: string
  message: string
  /**
   * `error` is a contradiction and `todo` is something not entered yet. Both stop the rehearsal. A `note` is worth
   * reading and doesn't.
   */
  level: 'error' | 'todo' | 'note'
}

/** Checks everything that could make a rehearsal meaningless. Messages are written for the coach. */
export function validatePlan(plan: Plan): Issue[] {
  const issues: Issue[] = []
  const add = (section: Section, field: string, message: string, level: Issue['level'] = 'error') =>
    issues.push({ section, field, message, level })
  const names = new Names(plan.champions)

  if (plan.firstPick === 'us') {
    add('series', 'firstPick', 'LastLock rehearses the team that picks last. Switch seats to rehearse from the other side.')
  }

  if (plan.kind === 'series') {
    checkSeries(plan, names, add)
    checkDraft(plan, names, add)
  } else {
    for (const team of TEAMS) {
      if (new Set(plan.openRoles[team]).size !== 2) {
        add('players', `open.${team}`, 'Choose exactly two roles.', 'todo')
      }
    }
  }
  checkPlayers(plan, names, add)
  checkLanes(plan, names, add)
  return issues
}

type Add = (section: Section, field: string, message: string, level?: Issue['level']) => void

function checkSeries(plan: Plan, names: Names, add: Add): void {
  const needed = Math.ceil(plan.bestOf / 2)
  if (gameNumber(plan) > plan.bestOf) {
    add('series', 'games', `A best of ${plan.bestOf} has no game ${gameNumber(plan)}. Remove an earlier game.`)
  }
  const running = { us: 0, them: 0 }
  plan.games.forEach((game, index) => {
    if (running.us >= needed || running.them >= needed) {
      const winner = running.us >= needed ? 'us' : 'them'
      add('history', `games.${index}`, `${teamName(plan, winner)} had already won the series before game ${index + 1}.`)
    }
    running[game.winner] += 1
  })
  const score = seriesScore(plan)
  const over = TEAMS.find((team) => score[team] >= needed)
  if (over && gameNumber(plan) <= plan.bestOf && running[over] === needed) {
    add('series', 'games', `${teamName(plan, over)} have already won ${score[over]} games, so there is no game ${gameNumber(plan)} to draft.`)
  }

  const seen = new Map<ChampionId, number>()
  plan.games.forEach((game, index) => {
    for (const team of TEAMS) {
      const picks = game.picks[team]
      if (picks.length !== 5) {
        add('history', `games.${index}.${team}`, `Enter five picks here. There are ${picks.length}.`, picks.length > 5 ? 'error' : 'todo')
      }
      for (const champion of picks) {
        const earlier = seen.get(champion)
        if (earlier === index + 1) add('history', `games.${index}.${team}`, `${names.of(champion)} is listed twice in game ${index + 1}.`)
        else if (earlier) {
          add('history', `games.${index}.${team}`, `${names.of(champion)} was used in game ${earlier}, so nobody could pick it in game ${index + 1}.`)
        } else seen.set(champion, index + 1)
      }
    }
  })
}

function checkDraft(plan: Plan, names: Names, add: Add): void {
  const used = usedEarlier(plan)
  const now = new Map<ChampionId, string>()
  for (const team of TEAMS) {
    const bans = plan.bans[team]
    if (bans.length !== 5) {
      add('draft', `bans.${team}`, `Enter five bans, or mark the ones that were skipped. There are ${bans.length}.`, 'todo')
    }
    for (const ban of bans) {
      if (!ban) continue
      if (now.has(ban)) add('draft', `bans.${team}`, `${names.of(ban)} is banned twice.`)
      if (used.has(ban)) {
        add('draft', `bans.${team}`, `${names.of(ban)} was already out after game ${used.get(ban)}. Check this ban.`, 'note')
      }
      now.set(ban, 'banned')
    }
  }
  for (const team of TEAMS) {
    const picks = plan.picks[team]
    if (picks.length !== 3) {
      add('draft', `picks.${team}`, `Enter the three champions already picked. There are ${picks.length}.`, 'todo')
    }
    for (const champion of picks) {
      const state = now.get(champion)
      if (state === 'banned') add('draft', `picks.${team}`, `${names.of(champion)} is banned in this game, so it can’t be a pick.`)
      else if (state === 'picked') add('draft', `picks.${team}`, `${names.of(champion)} is picked twice in this game.`)
      if (used.has(champion)) {
        add('draft', `picks.${team}`, `${names.of(champion)} was used in game ${used.get(champion)}, so it is gone for this series.`)
      }
      now.set(champion, 'picked')
    }
  }
}

function checkPlayers(plan: Plan, names: Names, add: Add): void {
  for (const team of TEAMS) {
    const { players, pins } = plan.teams[team]
    const roles = plan.kind === 'quick' ? ROLES.filter((role) => plan.openRoles[team].includes(role)) : ROLES
    let missingPool = false
    for (const role of roles) {
      if (players[role].pool.length === 0) {
        missingPool = true
        add('players', `pool.${team}.${role}`, team === 'us' ? 'Add at least one champion this player has prepared.' : 'Add at least one champion you expect from this player.', 'todo')
      }
    }
    const pinned = new Map<string, ChampionId>()
    let badPin = false
    for (const [champion, role] of Object.entries(pins)) {
      if (!players[role].pool.includes(champion)) {
        badPin = true
        add('players', `pool.${team}.${role}`, `${names.of(champion)} is fixed to ${ROLE_LABELS[role].toLowerCase()}, but ${playerName(plan, team, role)} doesn’t have it. Add it there or release it.`)
      }
      const other = pinned.get(role)
      if (other) {
        badPin = true
        add('players', `pool.${team}.${role}`, `${names.of(other)} and ${names.of(champion)} are both fixed to ${ROLE_LABELS[role].toLowerCase()}. Only one can play there.`)
      }
      pinned.set(role, champion)
    }
    if (plan.kind === 'series' && !missingPool && !badPin && plan.picks[team].length === 3) {
      const roster = new Roster(toProblem(plan)[team])
      const orphan = plan.picks[team].filter((champion) => roster.mask(champion) === 0)
      for (const champion of orphan) {
        add('players', `picks.${team}`, `Say who took ${names.of(champion)}.`, 'todo')
      }
      const crowded = orphan.length ? null : roster.crowded(plan.picks[team])
      if (crowded) {
        add('players', `picks.${team}`, `${names.list(crowded.champions)} can only go ${joinWords(crowded.roles.map((r) => ROLE_LABELS[r].toLowerCase()), 'or')}, so they can’t all be on the same team.`)
      }
    }
  }
}

function checkLanes(plan: Plan, names: Names, add: Add): void {
  if (plan.kind === 'quick') {
    for (const role of plan.lanesChecked) {
      if (!plan.openRoles.us.includes(role) || !plan.openRoles.them.includes(role)) {
        add('lanes', 'lanes', `${ROLE_LABELS[role]} is already settled for one team, so there is no matchup to check there.`)
      }
    }
  }
  const seen = new Map<string, string>()
  for (const record of plan.matchups) {
    const key = recordKey(record)
    if (record.ours === record.theirs) {
      add('lanes', 'matchups', `${names.of(record.ours)} can’t play against itself. Remove that matchup.`)
    }
    if (seen.has(key)) {
      add('lanes', 'matchups', `${names.of(record.ours)} against ${names.of(record.theirs)} ${ROLE_LABELS[record.role].toLowerCase()} is recorded more than once.`)
    }
    seen.set(key, record.status)
    if (plan.teams.us.players[record.role].id !== record.playerId) {
      add('lanes', 'matchups', `${names.of(record.ours)} against ${names.of(record.theirs)} was recorded for a different ${ROLE_LABELS[record.role].toLowerCase()} player. Confirm it with ${playerName(plan, 'us', record.role)}.`, 'note')
    }
  }
  if (plan.lanesChecked.length === 0) {
    add('lanes', 'lanes', 'No lane is chosen, so the rehearsal will only test which champions are left.', 'note')
  }
}

/** Everything that has to be settled before a rehearsal can start. */
export const errorsIn = (issues: readonly Issue[]): Issue[] => issues.filter((issue) => issue.level !== 'note')
