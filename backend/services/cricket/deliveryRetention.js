export function startDeliveryRetention({ shouldRun = () => true } = {}) {
  let busy = false
  async function tick() {
    if (busy || !shouldRun()) return
    busy = true
    try {
      const { pruneCompletedDeliveries } = await import('../../db/deliveryRetentionRepository.js')
      await pruneCompletedDeliveries()
    } catch (error) {
      console.error('Could not prune completed deliveries:', error.code || error.message)
    } finally {
      busy = false
    }
  }
  const timer = setInterval(tick, 30_000)
  timer.unref()
  return () => clearInterval(timer)
}
