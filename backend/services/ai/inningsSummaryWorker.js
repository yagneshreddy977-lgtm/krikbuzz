import { modelAvailable } from './modelClient.js'
import { chooseInningsHighlights, scorecardSummary, summaryOptions } from './inningsSummary.js'

export function startInningsSummaryWorker({ matchId = null, shouldRun = () => true } = {}) {
  let busy = false
  async function tick() {
    if (busy || !shouldRun()) return
    busy = true
    try {
      const { claimInningsSummary, readInningsFacts, writeInningsSummary } = await import('../../db/inningsSummaryRepository.js')
      const job = await claimInningsSummary(matchId)
      if (!job) return
      const facts = await readInningsFacts(job.match_id, job.cycle, job.innings)
      if (!facts) return
      const options = summaryOptions(facts)
      const fallback = scorecardSummary(options)
      const useModel = modelAvailable({ allowFallback: false })
      await writeInningsSummary(job, fallback, { pending: useModel })
      if (useModel) {
        let chosen
        try { chosen = await chooseInningsHighlights(options) } catch (error) {
          console.warn('Innings summary model unavailable:', error.cause?.code || error.name)
        }
        await writeInningsSummary(job, chosen ?? fallback)
      }
    } catch (error) {
      console.error('Innings summary worker could not process a summary:', error.code || error.name)
    } finally {
      busy = false
    }
  }
  const timer = setInterval(tick, 1000)
  timer.unref()
  return () => clearInterval(timer)
}
