import { parsePlan } from '../data/parsePlan'
import type { Plan } from '../domain/types'

const KEY = 'lastlock.plan.v2'

/** Keeps the coach's own plan in this browser. Licensed match data is never written. */
export function savePlan(plan: Plan | null): boolean {
  try {
    if (plan?.source.kind === 'licensed-local') return false
    if (!plan) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(plan))
    return true
  } catch {
    return false
  }
}

export function loadPlan(): Plan | null {
  try {
    const text = localStorage.getItem(KEY)
    if (!text) return null
    const result = parsePlan(text)
    return result.ok && result.plan.source.kind !== 'licensed-local' ? result.plan : null
  } catch {
    return null
  }
}
