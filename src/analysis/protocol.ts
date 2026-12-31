import { Engine, explorePractice, withPractice } from '../engine/engine'
import type { FourthResult, PracticeOption, Problem } from '../engine/types'
import type { ChampionId, Matchup } from '../domain/types'

export interface AnalysisRequest {
  revision: number
  problem: Problem
  fourth: ChampionId | null
  shortlist: Matchup[]
  preview: Matchup | null
}

/** Results for one layer: the plan as recorded, or the same plan with one matchup treated as practised. */
export interface Layer {
  current: FourthResult | null
  fourths: FourthResult[]
}

export interface Analysis {
  recorded: Layer
  previewed: Layer | null
  practice: PracticeOption[]
}

export interface AnalysisReply {
  revision: number
  analysis: Analysis
  milliseconds: number
}

/**
 * The full comparison, in small steps so the worker can drop a job as soon as the coach changes something. A reply is
 * only ever sent for a finished job. There is no partial result to mistake for a complete one.
 */
export function* runAnalysis(request: AnalysisRequest): Generator<void, Analysis> {
  const { problem, fourth, preview } = request
  const recorded = yield* runLayer(problem, fourth)
  const previewed = preview ? yield* runLayer(withPractice(problem, preview), fourth) : null
  const practice: PracticeOption[] = []
  if (fourth && recorded.current) {
    for (const change of request.shortlist) {
      practice.push(explorePractice(problem, fourth, change))
      yield
    }
  }
  return { recorded, previewed, practice }
}

function* runLayer(problem: Problem, fourth: ChampionId | null): Generator<void, Layer> {
  const engine = new Engine(problem)
  const candidates = engine.candidates()
  const fourths: FourthResult[] = []
  for (const candidate of candidates) {
    fourths.push(engine.analyseFourth(candidate))
    yield
  }
  return { fourths, current: fourths.find((result) => result.fourth === fourth) ?? null }
}
