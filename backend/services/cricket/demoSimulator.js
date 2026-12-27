import { getDemoPacing } from './demoPacing.js'

export function startDemoSimulator() {
  const pacing = getDemoPacing()
  const openingWindowEnds = Date.now() + pacing.match
  let busy = false
  let lastError
  async function tick() {
    if (busy) return
    busy = true
    try {
      const { advanceMatch, listSimulatedMatchIds } = await import('../../db/matchRepository.js')
      const matches = await listSimulatedMatchIds({ includeUnscheduledNew: Date.now() >= openingWindowEnds })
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
  const timer = setInterval(tick, 400)
  void tick()
  return () => clearInterval(timer)
}
