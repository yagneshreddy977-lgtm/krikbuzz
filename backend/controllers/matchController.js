// Layer 5 will replace this placeholder with the simulator.
export function simulateMatch(_req, res) {
  res.status(501).json({ error: 'The simulator is not available yet.' })
}
