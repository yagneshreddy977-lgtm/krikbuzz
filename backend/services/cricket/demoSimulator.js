export function startDemoSimulator() {
  let busy = false
  let lastError
  async function tick() {
    if (busy) return
    busy = true
    try {
      const { advanceMatch, listSimulatedMatchIds } = await import('../../db/matchRepository.js')
      // Keep a margin below the three-second delivery interval.
      const matches = await listSimulatedMatchIds()
      const results = await Promise.allSettled(matches.map(id => advanceMatch(id, { minimumDelay: 2200 })))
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
