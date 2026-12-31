/** Durations and curves. The same values are in src/styles/tokens.css for CSS transitions. */
export const TIME = { press: 140, reveal: 200, swap: 300, place: 340, sheet: 420, stagger: 90, hold: 320 } as const
export const EASE = { place: 'cubic-bezier(.2,.8,.2,1)', swap: 'cubic-bezier(.55,0,.2,1)' } as const

export interface Point {
  x: number
  y: number
}

const translate = ({ x, y }: Point) => `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`

export const stillness = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where an element is right now, including halfway through a movement. */
export function positionOf(element: HTMLElement): Point {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform)
  return { x: matrix.m41, y: matrix.m42 }
}

/** How far a plate can swing to the right on its way without leaving the window. */
export function roomToSwing(right: number, wanted: number): number {
  return Math.max(0, Math.min(wanted, document.documentElement.clientWidth - right - 2))
}

interface Travel {
  from: Point
  to: Point
  duration: number
  easing: string
  /** How far the path bows sideways at its middle, in pixels. Zero is a straight line. */
  bow?: number
  delay?: number
  fadeIn?: boolean
}

/**
 * Moves an element along a gently bowed path and leaves it exactly at its destination. The final position is written
 * to the element first, so cancelling the movement at any moment leaves the correct layout behind.
 */
export function travel(element: HTMLElement, { from, to, duration, easing, bow = 0, delay = 0, fadeIn }: Travel): Animation | null {
  element.getAnimations().forEach((animation) => animation.cancel())
  element.style.transform = translate(to)
  if (stillness() || (Math.hypot(to.x - from.x, to.y - from.y) < 0.5 && !fadeIn)) return null
  const steps = bow === 0 ? 1 : 24
  const frames = Array.from({ length: steps + 1 }, (_, i): Keyframe => {
    const t = i / steps
    return {
      transform: translate({
        x: from.x + (to.x - from.x) * t + bow * 4 * t * (1 - t),
        y: from.y + (to.y - from.y) * t,
      }),
      ...(fadeIn && (i === 0 || i === steps) ? { opacity: i === 0 ? 0 : 1 } : {}),
    }
  })
  return element.animate(frames, { duration, easing, delay, fill: 'backwards' })
}

/** Resolves true when every movement finished, false if any was replaced by a newer one. */
export async function arrived(animations: readonly (Animation | null)[]): Promise<boolean> {
  const results = await Promise.allSettled(animations.map((animation) => animation?.finished))
  return results.every((result) => result.status === 'fulfilled')
}

let changing = false
/** True while a screen change is carrying the plates across, so they shouldn't also make their own entrance. */
export const isChangingScreen = (): boolean => changing

/** Changes the whole screen while elements with the same `view-transition-name` travel to their new places. */
export function changeScreen(update: () => void): void {
  if (stillness() || !('startViewTransition' in document)) {
    update()
    return
  }
  const change = document.startViewTransition(() => {
    changing = true
    update()
    changing = false
  })
  // A second change replaces the first one. That isn't an error.
  change.finished.catch(() => undefined)
  change.ready.catch(() => undefined)
}
