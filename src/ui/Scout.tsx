import { openFiles } from '../data/uploads'
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { capital, Count, count, lane, plural } from '../app/language'
import { boardFrom, dayWords, lastDay, type ScoutedPlayer } from '../app/scout'
import { readMatchHistory, sharedChampions, type HistoryResult, type Appearance, type SharedChampion } from '../data/matchHistory'
import { joinWords } from '../domain/names'
import { ROLES, type Plan, type Role } from '../domain/types'
import { scoutingFiles } from '../example/scouting'
import { Button } from './bits'
import { MoreBelow, useMoreBelow } from './notes/Notes'

export interface MatchFiles {
  files: { name: string; text: string }[]
  madeUp: boolean
}

interface Props {
  source: MatchFiles | null
  onSource: (source: MatchFiles | null) => void
  /** The coach's open plan, when scouting started from it. */
  into: Plan | null
  /** Name of a saved plan that a new one would replace. */
  replacing: string | null
  onDone: (plan: Plan) => void
}

/** Match files in, champions on the board. It counts who has played what, and the coach decides what that means. */
export function Scout({ source, onSource, into, replacing, onDone }: Props) {
  const paper = useRef<HTMLElement>(null)
  const more = useMoreBelow(paper)
  const [before, setBefore] = useState(() => new Date().toISOString().slice(0, 10))
  const [except, setExcept] = useState('')
  const [notPlayed, setNotPlayed] = useState<ReadonlySet<string>>(new Set())
  const [teamId, setTeamId] = useState('')
  const [roles, setRoles] = useState<Record<string, Role>>({})
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set())
  const texts = useMemo(() => source?.files.map((file) => file.text) ?? [], [source])
  const query = useMemo(() => ({
    texts, options: { before: before || new Date().toISOString().slice(0, 10), exceptSeries: except.trim() || undefined, excludedStatuses: [...notPlayed] },
  }), [texts, before, except, notPlayed])
  const large = texts.some(text => text.length > 256_000)
  const [completed, setCompleted] = useState<{ query: typeof query; result: HistoryResult } | null>(null)
  useEffect(() => {
    if (!large) return
    const fail = () => setCompleted({ query, result: { ok: false, message: 'Couldn’t read this much match history. Try a smaller set of games.' } })
    let worker: Worker
    try {
      worker = new Worker(new URL('../data/history.worker.ts', import.meta.url), { type: 'module' })
    } catch { fail(); return }
    worker.onmessage = ({ data }: MessageEvent<HistoryResult>) => { setCompleted({ query, result: data }); worker.terminate() }
    worker.onerror = () => { fail(); worker.terminate() }
    worker.postMessage(query)
    return () => worker.terminate()
  }, [large, query])
  const direct = useMemo(() => !large && texts.length ? readMatchHistory(texts, query.options) : null, [large, texts, query])
  const busy = large && completed?.query !== query
  const result = large ? completed?.result : direct
  const report = result?.ok ? result.report : null
  const statuses = report?.statuses ?? []
  const teams = useMemo(() => {
    const found = new Map<string, { id: string; name: string; games: Set<string> }>()
    for (const entry of report?.appearances ?? []) {
      const team = found.get(entry.teamId) ?? { id: entry.teamId, name: entry.teamName, games: new Set<string>() }
      for (const game of entry.seen) team.games.add(`${game.seriesId}/${game.number}/${game.at}`)
      found.set(entry.teamId, team)
    }
    return [...found.values()].sort((a, b) => b.games.size - a.games.size || a.name.localeCompare(b.name))
  }, [report])
  const noPlayers = statuses.length > 0 && statuses.every(status => notPlayed.has(status))
  const team = teams.find((entry) => entry.id === teamId) ?? null
  const shared = useMemo(() => (report && team ? sharedChampions(report, team.id) : []), [report, team])
  const players = useMemo(() => {
    const byPlayer = new Map<string, Appearance[]>()
    for (const entry of report?.appearances ?? []) if (entry.teamId === team?.id) byPlayer.set(entry.playerId, [...(byPlayer.get(entry.playerId) ?? []), entry])
    // Players who share a champion come first. They are the reason the coach is here.
    const shares = (id: string) => shared.some((entry) => entry.players.some((player) => player.playerId === id))
    return [...byPlayer].sort(([a], [b]) => Number(shares(b)) - Number(shares(a)))
  }, [report, team, shared])

  const keyOf = (id: string, champion: string) => `${id}|${champion}`
  const chosen: ScoutedPlayer[] = players.flatMap(([id, entries]) => {
    const role = roles[id]
    const champions = entries.filter((entry) => accepted.has(keyOf(id, entry.champion.id))).map((entry) => entry.champion)
    return role && champions.length ? [{ name: entries[0]!.playerName, role, champions }] : []
  })
  const placed = players.filter(([id]) => roles[id])
  const twice = ROLES.find((role) => placed.filter(([id]) => roles[id] === role).length > 1)
  const homeless = players.find(([id, entries]) => !roles[id] && entries.some((entry) => accepted.has(keyOf(id, entry.champion.id))))
  const blocker = twice
    ? `Two players are down as ${lane(twice)}. Each role needs one player.`
    : homeless
      ? `Choose a role for ${homeless[1][0]!.playerName}.`
      : chosen.length === 0
        ? 'Choose their roles, then tick the champions you’d expect.'
        : ''
  const finish = (kind: Plan['kind']) => onDone(boardFrom(team!.name, chosen, { into, kind, madeUp: source!.madeUp }))
  const toggle = (keys: string[], on: boolean) => setAccepted((now) => {
    const next = new Set(now)
    for (const key of keys) if (on) next.add(key)
    else next.delete(key)
    return next
  })

  return (
    <main className="rehearse scout">
      <section className="board" aria-label="What their matches show">
        <div className="headline">
          <h1 key={team?.id ?? 'none'}>
            {!report ? <><span>Which champions </span><span>do they move around?</span></>
              : !teams.length ? <><span>No teams </span><span>to show yet</span></>
              : !team ? <><span>Who are you </span><span>preparing for?</span></>
                : shared.length === 0 ? <><span>Nobody there </span><span>shares a champion.</span></>
                  : <><span>{Count(shared.length)} {shared.length === 1 ? 'champion' : 'champions'} could </span><span>go to more than one player.</span></>}
          </h1>
        </div>
        {team && shared.length > 0 ? (
          <Shared entries={shared} roles={roles} />
        ) : (
          <>
          {!team && (!report || teams.length > 0) && (
            <div className="field-area lane-scale shared" role="img" aria-label="One champion, played by their top player and by their mid player.">
              <ul>
                <li className="track">
                  <p className="used"><b>Their top player</b><span>has played it</span></p>
                  <span className="plate plate-both"><span className="plate-name" style={{ '--len': 12 } as CSSProperties}>One champion</span></span>
                  <p className="used"><b>Their mid player</b><span>has played it too</span></p>
                </li>
              </ul>
            </div>
          )}
          <p className="scout-lead">
            {!report
              ? 'Find champions their players share and rehearse the likely lane swaps.'
              : !teams.length
                ? noPlayers ? 'Choose which players took part to bring their games back.' : 'Check the date, series and player filters. Each game needs two complete lineups.'
              : !team
                ? 'Choose a team to find champions that more than one player has used.'
                : `In these ${plural(team.games.size, 'game')}, every champion was played by one player only. You can still put their champions on the board.`}
          </p>
          </>
        )}
        {team && (
          <div className="scout-foot">
            <Button tone="solid" disabled={busy || Boolean(blocker)} onClick={() => finish('quick')}>{into ? 'Add them to your plan' : 'Put them on the board'}</Button>
            {!into && !busy && !blocker && <Button tone="line" onClick={() => finish('series')}>Prepare the whole series</Button>}
            <p role="status">{blocker || (!source?.madeUp ? 'This opens a temporary rehearsal. Your saved plan stays intact.' : replacing && !into ? `This replaces “${replacing}”. Save it as a file first if you want to keep it.` : `${Count(chosen.length)} ${chosen.length === 1 ? 'player' : 'players'} ready.`)}</p>
          </div>
        )}
      </section>

      <section className="notes" aria-label="Match files" ref={paper}>
        <div className="panel" aria-busy={busy}>
          {busy && <p role="status">Reading match history…</p>}
          {!source ? (
            <ChooseFiles onSource={onSource} />
          ) : busy && !report ? null : !report ? (
            <div className="stack">
              <h2>These files can’t be used yet.</h2>
              <p className="warning" role="alert">{result && !result.ok ? result.message : 'Choose games.csv and rosters.csv together.'}</p>
              <Button onClick={() => onSource(null)}>Choose again</Button>
            </div>
          ) : (
            <div className="stack">
              {!team ? (
                <>
                  <h2>{teams.length ? 'Teams in these files' : 'Check your filters'}</h2>
                  <ul className="lines">
                    {teams.map((entry) => (
                      <li key={entry.id}>
                        <button type="button" onClick={() => { setTeamId(entry.id); paper.current?.scrollTo({ top: 0 }) }}>
                          <b>{entry.name}</b>
                          <span>{capital(plural(entry.games.size, 'game'))}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <h2>{team.name}’s players</h2>
                  <p className="quiet">Assign each player a role and choose the champions you expect.</p>
                  {players.map(([id, entries]) => (
                    <PlayerCard key={id} id={id} entries={entries} role={roles[id] ?? null} shared={shared} accepted={accepted} keyOf={keyOf} onRole={(role) => setRoles((now) => ({ ...now, [id]: role }))} onToggle={toggle} />
                  ))}
                  <Button tone="text" onClick={() => setTeamId('')}>Choose another team</Button>
                </>
              )}
              {statuses.length > 1 && !notPlayed.size && <p className="warning">Check who played before using these results.</p>}
              <details className="plain">
                <summary>{capital(plural(report.games.length, 'finished game'))} used. Change which ones count</summary>
                {report.excluded.length > 0 && <details className="omissions">
                  <summary>What was left out?</summary>
                  <dl>{report.excluded.map(({ reason, count }) => (
                    <div key={reason}><dt>{capital(count === 1 ? reason.replace(/^games that weren’t/, 'game that wasn’t').replace(/^games /, 'game ').replace(/^players /, 'player ') : reason)}</dt><dd>{count}</dd></div>
                  ))}</dl>
                </details>}
                <div className="fields">
                  <label>
                    <span className="field-label">Only count games before</span>
                    <input className="input" type="date" value={before} onChange={(event) => setBefore(event.target.value)} />
                  </label>
                  <label>
                    <span className="field-label">Exclude a series (optional)</span>
                    <input className="input" type="text" value={except} onChange={(event) => setExcept(event.target.value)} />
                  </label>
                </div>
                {statuses.length > 0 && (
                  <fieldset>
                    <legend className="field-label">Which players took part?</legend>
                    {statuses.map((status) => (
                      <label className="tick" key={status}>
                        <input type="checkbox" checked={!notPlayed.has(status)} onChange={() => setNotPlayed((now) => flipped(now, status))} />
                        <span>{status || 'Blank'}</span>
                      </label>
                    ))}
                    {noPlayers && <p role="status">Choose at least one option.</p>}
                  </fieldset>
                )}
                <Button tone="text" onClick={() => { setTeamId(''); onSource(null) }}>Choose other files</Button>
              </details>
              <p className="quiet">
                {source.madeUp
                  ? 'Sample match history'
                  : 'This draft closes with the tab. You can’t save or print it.'}
              </p>
            </div>
          )}
        </div>
        {more && <MoreBelow paper={paper} />}
      </section>
    </main>
  )
}

const ROWS = 5

/** One plate for each shared champion. Both of its ends are cut to fit, because either player could take it. */
function Shared({ entries, roles }: { entries: SharedChampion[]; roles: Record<string, Role> }) {
  const rows = entries.slice(0, ROWS)
  return (
    <div className="field-area lane-scale shared" data-rows={rows.length}>
      <ul>
        {rows.map(({ champion, players }) => (
          <li key={champion.id} className="track">
            <Used entry={players[0]!} role={roles[players[0]!.playerId]} />
            <span className="plate plate-both">
              <span className="plate-name" style={{ '--len': Math.max(4, champion.label.length), '--longest': Math.max(4, ...champion.label.split(' ').map((word) => word.length)) } as CSSProperties}>{champion.label}</span>
            </span>
            <Used entry={players[1]!} role={roles[players[1]!.playerId]} more={players.length - 2} />
          </li>
        ))}
      </ul>
      {entries.length > ROWS && <p>And {joinWords(entries.slice(ROWS).map((entry) => entry.champion.label))}.</p>}
    </div>
  )
}

function Used({ entry, role, more = 0 }: { entry: Appearance; role?: Role; more?: number }) {
  return (
    <p className="used">
      <b>{entry.playerName}{role && `, ${lane(role)}`}</b>
      <span>{capital(plural(entry.games, 'game'))}, last on {lastDay(entry)}{more > 0 && `, and ${count(more)} more`}</span>
    </p>
  )
}

function PlayerCard({ id, entries, role, shared, accepted, keyOf, onRole, onToggle }: {
  id: string
  entries: Appearance[]
  role: Role | null
  shared: SharedChampion[]
  accepted: ReadonlySet<string>
  keyOf: (id: string, champion: string) => string
  onRole: (role: Role) => void
  onToggle: (keys: string[], on: boolean) => void
}) {
  const name = entries[0]!.playerName
  const keys = entries.map((entry) => keyOf(id, entry.champion.id))
  const every = keys.every((key) => accepted.has(key))
  return (
    <fieldset className="scouted">
      <legend>{name}</legend>
      <div className="choice" role="radiogroup" aria-label={`${name}’s role`}>
        {ROLES.map((option) => (
          <label key={option}>
            <input type="radio" name={`role-${id}`} checked={role === option} onChange={() => onRole(option)} />
            <span>{capital(lane(option))}</span>
          </label>
        ))}
      </div>
      <ul>
        {entries.map((entry) => {
          const others = shared.find((item) => item.champion.id === entry.champion.id)?.players.filter((other) => other.playerId !== id) ?? []
          const key = keyOf(id, entry.champion.id)
          return (
            <li key={key}>
              <label className="tick">
                <input type="checkbox" checked={accepted.has(key)} onChange={(event) => onToggle([key], event.target.checked)} />
                <span>{entry.champion.label}</span>
                {others.length > 0 && <small>{joinWords(others.map((other) => other.playerName))} too</small>}
              </label>
              <details>
                <summary aria-label={`${capital(plural(entry.games, 'game'))} on ${entry.champion.label}`}>{capital(plural(entry.games, 'game'))}</summary>
                <ul>
                  {entry.seen.map((game) => (
                    <li key={`${game.seriesId}/${game.number}/${game.at}`}>{dayWords(game.at)}, game {game.number} against {game.against}</li>
                  ))}
                </ul>
              </details>
            </li>
          )
        })}
      </ul>
      <Button tone="text" onClick={() => onToggle(keys, !every)}>{every ? `Untick all of ${name}’s` : `Tick all ${entries.length}`}</Button>
    </fieldset>
  )
}

function ChooseFiles({ onSource }: { onSource: (source: MatchFiles) => void }) {
  const id = useId()
  const [problem, setProblem] = useState('')
  const [over, setOver] = useState(false)
  const token = useRef(0)
  useEffect(() => () => { token.current++ }, [])
  const take = async (list: FileList | null, input?: HTMLInputElement) => {
    const files = [...(list ?? [])]
    if (files.length === 0) return
    if (input) input.value = ''
    const request = ++token.current
    setProblem('')
    try {
      const { texts } = await openFiles(files, true)
      if (request === token.current) onSource({ files: texts, madeUp: false })
    } catch (error) {
      if (request === token.current) setProblem(error instanceof Error && !(error instanceof DOMException) ? error.message : 'Choose the files again.')
    }
  }
  return (
    <div className="stack">
      <h2>Open their match files</h2>
      <div
        className="drop"
        data-over={over || undefined}
        onDragOver={(event) => { event.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); void take(event.dataTransfer.files) }}
      >
        <label htmlFor={id}>Choose games.csv and rosters.csv together</label>
        <input id={id} type="file" multiple accept=".csv,text/csv" onChange={(event) => void take(event.target.files, event.target)} />
        <p>Drop both files here or choose them together.</p>
      </div>
      {problem && <p className="warning" role="alert">{problem}</p>}
      <Button onClick={() => onSource({ files: scoutingFiles(), madeUp: true })}>Explore a sample team</Button>
      <details className="plain"><summary>Which files do I need?</summary>
        <p>Choose games.csv and rosters.csv from the same GRID export. Each file can be up to 32 MB.</p>
        <p>These drafts stay in this tab. Saving and printing are unavailable.</p>
      </details>
    </div>
  )
}

function flipped(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(set)
  if (!next.delete(key)) next.add(key)
  return next
}
