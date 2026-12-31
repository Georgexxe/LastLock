import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { ROLE_LABELS } from '../domain/plan'
import type { Names } from '../domain/names'
import type { ChampionId, MatchupStatus, Role } from '../domain/types'
import { arrived, EASE, isChangingScreen, positionOf, roomToSwing, TIME, travel, type Point } from '../motion/motion'

export type LaneState = MatchupStatus | 'unchecked' | 'open'

export interface LaneView {
  role: Role
  ours: ChampionId | null
  theirs: ChampionId | null
  ourPlayer: string
  theirPlayer: string
  state: LaneState
  /** The state depends on the matchup being tried out, not on recorded practice. */
  trial: boolean
}

interface Props {
  lanes: LaneView[]
  names: Names
  /** Our last pick, drawn as the plate under discussion. */
  candidate: ChampionId | null
  /** Screen position the next plate of ours should travel from. */
  origin: RefObject<DOMRect | null>
  /** Changes whenever the result on the board changes, even if no plate has to move. */
  stamp: string
  /** Champions they have taken whose lanes aren't known yet. They wait below the lanes. */
  bench?: readonly ChampionId[]
  /** The question the bench leaves open. */
  benchWords?: string
  /** Goes below the lanes, in the space the bench leaves. */
  foot?: ReactNode
  /** Called once every plate has come to rest. Never called for a movement that was replaced. */
  onRest: () => void
}

type Side = 'us' | 'them'
interface PlateView {
  key: string
  champion: ChampionId
  side: Side
  /** A lane, or a place on the bench. */
  place: Role | `bench-${number}`
  locked: boolean
}

const WORDS: Record<LaneState, string> = {
  prepared: 'Practised',
  unprepared: 'Unprepared',
  unknown: 'Unknown',
  unchecked: 'Not checked',
  open: '',
}

/**
 * The lanes and the plates on them. Slots are laid out by CSS; plates float above and are moved to whichever slot
 * their champion is in. A plate keeps its identity when its champion changes lane, so it travels.
 */
export function Board({ lanes, names, candidate, origin, stamp, bench = [], benchWords, foot, onRest }: Props) {
  const field = useRef<HTMLDivElement>(null)
  const ghosts = useRef<HTMLDivElement>(null)
  const elements = useRef(new Map<string, HTMLDivElement>())
  const known = useRef(new Map<string, { champion: ChampionId; side: Side; html: string; at: Point; width: number; height: number; benched: boolean }>())
  const rest = useRef(onRest)
  rest.current = onRest
  const [still, setStill] = useState(true)

  const waiting = bench.map((champion, index): PlateView => ({ key: `them:${champion}`, champion, side: 'them', place: `bench-${index}`, locked: false }))
  const inLanes = lanes.flatMap((lane): PlateView[] => [
    ...(lane.ours ? [{ key: `us:${lane.ours}`, champion: lane.ours, side: 'us' as const, place: lane.role, locked: false }] : []),
    ...(lane.theirs
      ? [{ key: `them:${lane.theirs}`, champion: lane.theirs, side: 'them' as const, place: lane.role, locked: lane.state === 'prepared' }]
      : []),
  ])
  const plates = [...inLanes, ...waiting]
  // A stable DOM order keeps React from moving nodes, which would cancel their animations.
  const ordered = [...plates].sort((a, b) => a.key.localeCompare(b.key))
  // The start screen has one plate of ours and two of theirs. These are the ones that carry over.
  const carried = new Map<string, string>()
  const mine = plates.filter((plate) => plate.side === 'us' && plate.champion !== candidate).at(-1)
  if (mine) carried.set(mine.key, 'plate-us')
  plates.filter((plate) => plate.side === 'them').slice(0, 2).forEach((plate, index) => carried.set(plate.key, `plate-them-${index}`))
  const layout = plates.map((plate) => `${plate.key}@${plate.place}${plate.locked ? '+' : ''}`).join(' ')

  const place = useCallback((animate: boolean) => {
    const root = field.current!
    const seam = parseFloat(getComputedStyle(root).getPropertyValue('--seam')) || 0
    // The notch is a share of the plate's height. Read it from a drawn plate slot rather than repeating the sum here.
    const notch = root.querySelector<HTMLElement>('.notch')!.getBoundingClientRect().width
    const frame = root.getBoundingClientRect()
    const within = (element: HTMLElement): Point => {
      const box = element.getBoundingClientRect()
      // Whole pixels keep the names as sharp as the text around them.
      return { x: Math.round(box.left - frame.left), y: Math.round(box.top - frame.top) }
    }
    const target = (plate: PlateView): { at: Point; slot: HTMLElement } => {
      const slot = root.querySelector<HTMLElement>(plate.place.startsWith('bench') ? `[data-slot="${plate.place}"]` : `[data-slot="${plate.side}-${plate.place}"]`)!
      const at = within(slot)
      if (!plate.locked) return { at, slot }
      const ours = root.querySelector<HTMLElement>(`[data-slot="us-${plate.place}"]`)!
      return { at: { x: Math.round(ours.getBoundingClientRect().right - frame.left - notch + seam), y: at.y }, slot }
    }

    const moves: (Animation | null)[] = []
    const next: typeof known.current = new Map()
    let entering = 0
    // Two plates changing lanes bow in opposite directions, so they pass beside each other.
    const travelling = plates.filter((plate) => plate.side === 'them' && known.current.has(plate.key))
    for (const plate of plates) {
      const element = elements.current.get(plate.key)
      if (!element) continue
      const { at, slot } = target(plate)
      const before = known.current.get(plate.key)
      const from = before ? positionOf(element) : at
      const { width, height } = slot.getBoundingClientRect()
      next.set(plate.key, { champion: plate.champion, side: plate.side, html: element.outerHTML, at, width, height, benched: plate.place.startsWith('bench') })
      if (!animate) {
        travel(element, { from: at, to: at, duration: 0, easing: 'linear' })
        continue
      }
      if (before?.benched && !plate.place.startsWith('bench')) {
        // The reveal. Each waiting champion goes straight to the lane it was meant for, one after the other.
        moves.push(travel(element, { from, to: at, duration: TIME.reveal * 2, easing: EASE.swap, delay: entering++ * TIME.stagger }))
      } else if (before) {
        const changesLane = Math.abs(at.y - from.y) > height / 2
        const down = at.y > from.y
        const swing = width * (travelling.length > 1 ? 0.13 + travelling.indexOf(plate) * 0.01 : 0.1)
        moves.push(
          travel(element, {
            from,
            to: at,
            duration: changesLane ? TIME.swap : TIME.reveal,
            easing: changesLane ? EASE.swap : EASE.place,
            bow: changesLane ? (down ? roomToSwing(frame.left + at.x + width, swing) : -swing) : 0,
          }),
        )
      } else if (plate.side === 'us' && origin.current) {
        const start = { x: origin.current.left - frame.left, y: origin.current.top - frame.top }
        origin.current = null
        moves.push(travel(element, { from: start, to: at, duration: TIME.place, easing: EASE.place }))
      } else {
        const offset = plate.side === 'us' ? -width * 0.25 : width * 0.35
        const delay = plate.side === 'them' ? entering++ * TIME.stagger : 0
        moves.push(travel(element, { from: { x: at.x + offset, y: at.y }, to: at, duration: TIME.place, easing: EASE.place, delay, fadeIn: true }))
      }
    }

    // Plates that left the board slide back the way they came. They are copies: React has already removed the originals.
    if (animate && ghosts.current) {
      for (const [key, plate] of known.current) {
        if (next.has(key)) continue
        const holder = document.createElement('div')
        holder.innerHTML = plate.html
        const ghost = holder.firstElementChild as HTMLElement
        ghosts.current.append(ghost)
        const away = { x: plate.at.x + (plate.side === 'us' ? -1 : 1) * plate.width * 0.35, y: plate.at.y }
        const leaving = travel(ghost, { from: plate.at, to: away, duration: TIME.reveal, easing: 'ease-in' })
        if (!leaving) ghost.remove()
        else {
          ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TIME.reveal, easing: 'ease-in', fill: 'forwards' })
          void arrived([leaving]).then(() => ghost.remove())
        }
      }
    }
    known.current = next
    return moves
  }, [layout]) // eslint-disable-line -- plates and origin are read fresh whenever the layout string changes

  useLayoutEffect(() => {
    const moves = place(!isChangingScreen())
    const moving = moves.filter(Boolean)
    if (moving.length === 0) {
      setStill(true)
      rest.current()
      return
    }
    let live = true
    setStill(false)
    void arrived(moving).then((finished) => {
      if (!live || !finished) return
      setStill(true)
      rest.current()
    })
    return () => {
      live = false
    }
  }, [place, stamp])

  useLayoutEffect(() => {
    let width = field.current!.offsetWidth
    let height = field.current!.offsetHeight
    const observer = new ResizeObserver(() => {
      const box = field.current
      if (!box || (box.offsetWidth === width && box.offsetHeight === height)) return
      width = box.offsetWidth
      height = box.offsetHeight
      place(false)
    })
    observer.observe(field.current!)
    return () => observer.disconnect()
  }, [place])

  return (
    <div className={`field${still ? ' is-still' : ''}`} ref={field} data-lanes={lanes.length}>
      {lanes.map((lane) => (
        <section className="lane" key={lane.role} data-state={lane.state} data-trial={lane.trial || undefined} aria-label={describe(lane, names)}>
          <header className="lane-head" aria-hidden="true">
            <span className="lane-name">{ROLE_LABELS[lane.role]}</span>
            <span className="lane-us">{lane.ourPlayer}</span>
            <span className="lane-them">{lane.theirPlayer}</span>
          </header>
          <div className="track" aria-hidden="true">
            <div className="slot slot-us" data-slot={`us-${lane.role}`}>{!lane.ours && <span>Your pick</span>}</div>
            <div className="between">
              <span>{lane.state === 'prepared' ? '' : WORDS[lane.state]}</span>
            </div>
            <div className="slot slot-them" data-slot={`them-${lane.role}`}>{!lane.theirs && <span>{bench.length ? "Hidden" : "Their pick"}</span>}</div>
            <div className="after">
              <span>{lane.state === 'prepared' ? (lane.trial ? 'If practised' : WORDS.prepared) : ''}</span>
            </div>
          </div>
        </section>
      ))}
      {ordered.map((plate) => (
        <div
          key={plate.key}
          ref={(element) => {
            if (element) elements.current.set(plate.key, element)
            else elements.current.delete(plate.key)
          }}
          className={`plate plate-${plate.side}${plate.side === 'us' && plate.champion === candidate ? ' is-candidate' : ''}`}
          data-champion={plate.champion}
          style={{ viewTransitionName: carried.get(plate.key) ?? 'none' }}
          aria-hidden="true"
        >
          <span className="plate-name" style={{ '--len': Math.max(4, names.of(plate.champion).length) } as CSSProperties}>
            {names.of(plate.champion)}
          </span>
        </div>
      ))}
      {(bench.length > 0 || foot) && (
        <div className="bench">
          {bench.map((champion, index) => (
            <div key={champion} className="bench-slot" data-slot={`bench-${index}`} aria-hidden="true" />
          ))}
          {bench.length > 0 && benchWords && <p className="bench-words">{benchWords}</p>}
          {bench.length === 0 && foot}
        </div>
      )}
      <div className="notch" aria-hidden="true" />
      <div className="ghosts" ref={ghosts} aria-hidden="true" />
    </div>
  )
}

function describe(lane: LaneView, names: Names): string {
  const ours = lane.ours ? names.of(lane.ours) : 'no pick yet'
  const theirs = lane.theirs ? names.of(lane.theirs) : 'no pick yet'
  const state = lane.state === 'open' ? '' : ` ${WORDS[lane.state]}${lane.trial ? ', if this were practised' : ''}.`
  return `${ROLE_LABELS[lane.role]} lane: ours ${ours}, theirs ${theirs}.${state}`
}
