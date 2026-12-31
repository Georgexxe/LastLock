import { runAnalysis, type Analysis, type AnalysisReply, type AnalysisRequest } from './protocol'

type Request = Omit<AnalysisRequest, 'revision'>

export interface Port {
  postMessage(request: AnalysisRequest): void
  onmessage: ((event: MessageEvent<AnalysisReply>) => void) | null
}

/**
 * Sends work to the analysis worker and hands back only the answer to the newest question. Each request gets a
 * revision number, and a reply with any other number is thrown away.
 */
export class AnalysisClient {
  private revision = 0

  constructor(
    private readonly port: Port,
    private readonly onResult: (analysis: Analysis | null) => void,
  ) {
    port.onmessage = (event) => {
      if (event.data.revision === this.revision) this.onResult(event.data.analysis)
    }
  }

  /** Clears the previous answer at once, then asks. */
  ask(request: Request): void {
    this.revision += 1
    this.onResult(null)
    this.port.postMessage({ ...request, revision: this.revision })
  }

  /** Forgets anything still being worked out. */
  cancel(): void {
    this.revision += 1
    this.onResult(null)
  }
}

/** Runs the same job on the page when workers are unavailable. */
export function pagePort(): Port {
  const port: Port = {
    onmessage: null,
    postMessage(request) {
      setTimeout(() => {
        const job = runAnalysis(request)
        let step = job.next()
        while (!step.done) step = job.next()
        port.onmessage?.({ data: { revision: request.revision, analysis: step.value, milliseconds: 0 } } as MessageEvent<AnalysisReply>)
      })
    },
  }
  return port
}
