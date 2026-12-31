import { runAnalysis, type AnalysisReply, type AnalysisRequest } from './protocol'

let latest = 0

self.onmessage = async (event: MessageEvent<AnalysisRequest>) => {
  const request = event.data
  latest = request.revision
  const started = performance.now()
  const job = runAnalysis(request)
  let lastBreath = started
  for (;;) {
    const step = job.next()
    if (step.done) {
      const reply: AnalysisReply = {
        revision: request.revision,
        analysis: step.value,
        milliseconds: performance.now() - started,
      }
      self.postMessage(reply)
      return
    }
    if (performance.now() - lastBreath > 12) {
      // Let a newer request in. If one arrived, this job is out of date.
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (latest !== request.revision) return
      lastBreath = performance.now()
    }
  }
}
