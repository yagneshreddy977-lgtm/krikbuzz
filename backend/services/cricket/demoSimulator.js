export function startDemoSimulator() {
  let busy = false
  let lastError
  async function tick() {
    if (busy) return
    busy = true
    try {
      const { advanceMatch } = await import('../../db/matchRepository.js')
      // Keep a margin below the three-second delivery interval.
      await advanceMatch('demo', { minimumDelay: 2200 })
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
