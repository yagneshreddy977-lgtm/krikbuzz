import { getDemoPacing } from './demoPacing.js'

export function startDemoSimulator({ shouldRun = () => true } = {}) {
  const pacing = getDemoPacing()
  const openingWindowEnds = Date.now() + pacing.match
  let busy = false
  let lastError
  async function tick() {
    if (busy || !shouldRun()) return
    busy = true
    try {
      const { advanceMatch, listDueSimulatedMatchIds } = await import('../../db/matchRepository.js')
      const matches = await listDueSimulatedMatchIds(pacing, { includeUnscheduledNew: Date.now() >= openingWindowEnds })
      const results = await Promise.allSettled(matches.map(id => advanceMatch(id, { pacing })))
      const failed = results.find(result => result.status === 'rejected')
      if (failed) throw failed.reason
      lastError = undefined
    } catch (error) {
      const code = error.code || error.name
      if (code !== lastError) console.error('Demo simulator could not save a delivery', code)
      lastError = code
    } finally {
      busy = false
    }
  }
  const timer = setInterval(tick, 500)
  void tick()
  return () => clearInterval(timer)
}
