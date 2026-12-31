import { matchupKey, type DraftLine, type Matchup, type Plan } from '../domain/types'
import { game5 } from '../example/game5'
import { settle } from './edits'
import { fourthPicks, review, startRun, type Run } from './run'

export type Screen = 'start' | 'scout' | 'edit' | 'run' | 'rehearse' | 'sheet'
export type Tab = 'pair' | 'pairs' | 'fourth' | 'practice' | 'players'

/** One step the coach can take back. */
interface Step {
  plan: Plan
  label: string
}

export interface Workspace {
  plan: Plan
  past: Step[]
  future: Step[]
}

/** What the coach is looking at. None of this is part of the plan, and none of it is saved. */
export interface View {
  tab: Tab
  drillFocus?: { choices: Matchup[]; locked: string | null }
  /** Which of their lineups is on the board, by its checked lanes. Null means the first one. */
  lineup: string | null
  /** The one matchup being treated as practised, if any. */
  preview: Matchup | null
  /** The practice table is open before a pick is made. */
  notesOpen: boolean
  /** Draft lines the coach stepped away from, newest last. */
  trail: DraftLine[]
  /** The run-through in progress or just finished, if there is one. */
  run: Run | null
}

export interface AppState {
  screen: Screen
  /** The coach's own plan. The example never touches it. */
  own: Workspace | null
  temporary: Workspace | null
  example: Workspace | null
  active: 'own' | 'example' | 'temporary' | null
  view: View
}

const freshView: View = { tab: 'pair', lineup: null, preview: null, notesOpen: false, trail: [], run: null }
export const emptyState: AppState = { screen: 'start', own: null, temporary: null, example: null, active: null, view: freshView }

const HISTORY = 100
const open = (plan: Plan): Workspace => ({ plan, past: [], future: [] })

export type Action =
  | { type: 'go'; screen: Screen }
  | { type: 'open-example' }
  | { type: 'open-own'; plan: Plan; screen: Screen }
  /** Leaves the run-through with its current pair and pick on the board. */
  | { type: 'choose-drill' }
  | { type: 'closer'; run: Run; practice?: boolean }
  /** Writes up the first pair that caught the coach. */
  | { type: 'to-sheet'; run: Run }
  | { type: 'resume' }
  | { type: 'discard-own' }
  /** Applies an edit. `label` finishes the sentence "Undo: …". */
  | { type: 'edit'; label: string; change: (plan: Plan) => Plan; view?: Partial<View> }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset' }
  /** Goes through their pairs one at a time. Falls back to the board when there is nothing to go through yet. */
  | { type: 'run'; before?: number }
  | { type: 'view'; view: Partial<View> }

export const workspace = (state: AppState): Workspace | null => (state.active ? state[state.active] : null)

export function reduce(state: AppState, action: Action): AppState {
  const work = workspace(state)
  const put = (next: Workspace, view: Partial<View> = {}): AppState =>
    state.active ? { ...state, [state.active]: next, view: tidy({ ...state.view, ...view }, next.plan) } : state

  switch (action.type) {
    case 'choose-drill':
      return { ...state, screen: 'rehearse', view: { ...state.view, tab: 'practice', preview: null, drillFocus: undefined } }
    case 'go':
      return { ...state, screen: action.screen, view: { ...state.view, preview: null, drillFocus: undefined } }
    case 'open-example':
      return begin({ ...state, example: open(game5()), active: 'example', view: freshView }, 0)
    case 'open-own':
      if (action.plan.source.kind === 'licensed-local') {
        return { ...state, screen: action.screen, temporary: open(settle(action.plan)), active: 'temporary', view: freshView }
      }
      return { ...state, screen: action.screen, temporary: null, own: open(settle(action.plan)), active: 'own', view: freshView }
    case 'run':
      return begin(state, action.before ?? 0)
    case 'closer':
    case 'to-sheet': {
      const { run } = action
      const index = action.type === 'closer' ? run.at : Math.max(0, work ? review(work.plan, run).findIndex((entry) => entry.outcome !== 'held') : 0)
      const pair = run.pairs[index]!
      const line: DraftLine = { fourth: run.fourth, reply: pair, fifth: run.picks[index] ?? null }
      const compare = action.type === 'closer' && action.practice
      const changes = compare && work ? review(work.plan, run).find(item => item.pair === pair)?.repairs ?? [] : []
      const next = reduce(state, {
        type: 'edit', label: compare ? 'compare drills' : 'put a pair on the board',
        change: (plan) => ({ ...plan, line }),
        view: { tab: compare ? 'practice' : 'pair', notesOpen: true, lineup: run.lineup, preview: null,
          drillFocus: compare ? { choices: changes, locked: line.fifth?.champion ?? null } : undefined },

      })
      return { ...next, screen: action.type === 'closer' ? 'rehearse' : 'sheet' }
    }
    case 'resume':
      return state.own ? { ...state, screen: 'edit', temporary: null, active: 'own', view: freshView } : state
    case 'discard-own':
      return { ...state, own: null, active: state.active === 'own' ? null : state.active, screen: 'start', view: freshView }
    case 'edit': {
      if (!work) return state
      const plan = action.change(work.plan)
      if (plan.source.kind === 'licensed-local' && state.active !== 'temporary') {
        return reduce(state, { type: 'open-own', screen: state.screen, plan })
      }
      if (plan === work.plan) return action.view ? { ...state, view: tidy({ ...state.view, ...action.view }, plan) } : state
      const before = work.plan.line
      const trail =
        plan.line.fourth !== before.fourth && before.fourth
          ? [...state.view.trail.filter((line) => line.fourth !== before.fourth), before].slice(-10)
          : state.view.trail
      // Typing a name is one change, however many letters it takes.
      const typing = action.label.startsWith('rename') && work.past.at(-1)?.label === action.label
      const past = typing ? work.past : [...work.past, { plan: work.plan, label: action.label }].slice(-HISTORY)
      return put({ plan, past, future: [] }, { trail, ...(changesDraft(work.plan, plan) ? { run: null, drillFocus: undefined } : {}), ...action.view })
    }
    case 'undo': {
      const step = work?.past.at(-1)
      if (!work || !step) return state
      return put(
        { plan: step.plan, past: work.past.slice(0, -1), future: [...work.future, { plan: work.plan, label: step.label }] },
        { preview: null, lineup: null, ...(changesDraft(work.plan, step.plan) ? { run: null, drillFocus: undefined } : {}) },
      )
    }
    case 'redo': {
      const step = work?.future.at(-1)
      if (!work || !step) return state
      return put(
        { plan: step.plan, past: [...work.past, { plan: work.plan, label: step.label }], future: work.future.slice(0, -1) },
        { preview: null, lineup: null, ...(changesDraft(work.plan, step.plan) ? { run: null, drillFocus: undefined } : {}) },
      )
    }
    case 'reset': {
      if (!work) return state
      if (state.active === 'example') return { ...state, example: open(game5()), view: freshView }
      const first = work.past[0]?.plan ?? work.plan
      if (first === work.plan) return state
      return put({ plan: first, past: [...work.past, { plan: work.plan, label: 'Reset' }], future: [] }, freshView)
    }
    case 'view':
      return { ...state, view: { ...state.view, ...(action.view.tab ? { drillFocus: undefined } : {}), ...action.view } }
  }
}

function begin(state: AppState, before: number): AppState {
  const plan = workspace(state)?.plan
  if (!plan) return state
  const view: View = { ...state.view, preview: null, notesOpen: false, drillFocus: undefined, run: null }
  // Without a lane to check there is nothing to be caught by, so the board shows availability instead.
  if (plan.lanesChecked.length === 0) return { ...state, screen: 'rehearse', view }
  if (needsFourth(plan)) return { ...state, screen: 'run', view }
  const run = startRun(plan, plan.line.fourth!, before)
  return { ...state, screen: run ? 'run' : 'rehearse', view: { ...view, run } }
}

/** A run-through opens with our fourth pick when the plan has none, or has one that is gone. */
export const needsFourth = (plan: Plan): boolean => plan.line.fourth === null || !fourthPicks(plan).includes(plan.line.fourth)

/** A run-through belongs to one draft. Marking a matchup keeps it going; changing who can play what ends it. */
const changesDraft = (before: Plan, after: Plan): boolean =>
  (['champions', 'games', 'bans', 'picks', 'teams', 'openRoles', 'lanesChecked', 'kind', 'firstPick'] as const).some((part) => before[part] !== after[part])

/** A preview ends as soon as the matchup is actually recorded as practised, or is no longer on the shortlist. */
function tidy(view: View, plan: Plan): View {
  if (!view.preview) return view
  const key = matchupKey(view.preview)
  const done = plan.matchups.some((m) => matchupKey(m) === key && m.status === 'prepared' && m.playerId === plan.teams.us.players[m.role].id)
  const listed = view.tab === 'practice' || plan.shortlist.some((m) => matchupKey(m) === key)
  return done || !listed ? { ...view, preview: null } : view
}
