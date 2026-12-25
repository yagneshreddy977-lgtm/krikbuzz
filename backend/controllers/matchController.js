export async function getMatches(_req, res) {
  const { listMatches } = await import('../db/matchRepository.js')
  res.json({ matches: await listMatches() })
}

export async function getBalls(req, res) {
  const { readBalls } = await import('../db/matchRepository.js')
  const balls = await readBalls(req.params.id, req.ballCursor)
  if (balls === null) return res.status(404).json({ error: 'Match not found.' })
  res.json({ balls })
}

export async function simulateMatch(req, res) {
  const { advanceMatch } = await import('../db/matchRepository.js')
  const ball = await advanceMatch(req.params.id)
  if (!ball) return res.status(404).json({ error: 'Match not found.' })
  res.json({ ball })
}

export async function getScorecard(req, res) {
  const { readScorecard } = await import('../db/matchRepository.js')
  const scorecard = await readScorecard(req.params.id)
  if (!scorecard) return res.status(404).json({ error: 'Match not found.' })
  res.json(scorecard)
}

export async function getOverTotals(req, res) {
  const { readOverTotals } = await import('../db/matchRepository.js')
  const totals = await readOverTotals(req.params.id)
  if (!totals) return res.status(404).json({ error: 'Match not found.' })
  res.json(totals)
}

export async function getMatchHistory(req, res) {
  const { readMatchHistory } = await import('../db/matchRepository.js')
  const history = await readMatchHistory(req.params.id)
  if (!history) return res.status(404).json({ error: 'Match not found.' })
  res.json({ history })
}

export async function getCycleDeliveries(req, res) {
  const cycle = Number(req.params.cycle)
  const rawBefore = req.query.before
  const before = rawBefore === undefined ? null : Number(rawBefore)
  if (!/^\d+$/.test(req.params.cycle) || !Number.isInteger(cycle) || cycle < 1 || cycle > 2147483647
    || (before !== null && (typeof rawBefore !== 'string' || !/^\d+$/.test(rawBefore) || !Number.isSafeInteger(before) || before < 1))) {
    return res.status(400).json({ error: 'Choose a valid match cycle and delivery cursor.' })
  }
  const { readCycleDeliveries } = await import('../db/matchRepository.js')
  const data = await readCycleDeliveries(req.params.id, cycle, before)
  if (!data) return res.status(404).json({ error: 'Completed match not found.' })
  res.json(data)
}
