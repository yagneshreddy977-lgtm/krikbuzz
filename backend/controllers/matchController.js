import { viewerActivity } from '../services/cricket/viewerActivity.js'

export async function getMatches(_req, res) {
  viewerActivity.noteVisit()
  const { listMatches } = await import('../db/matchRepository.js')
  res.json({ matches: await listMatches() })
}

export async function getBalls(req, res) {
  const { readBalls, getPrunedThrough } = await import('../db/matchRepository.js')
  const balls = await readBalls(req.params.id, req.ballCursor)
  if (balls === null) return res.status(404).json({ error: 'Match not found.' })
  const prunedThrough = balls[0]?.seq === req.ballCursor + 1 ? 0 : await getPrunedThrough(req.params.id)
  res.json(prunedThrough > req.ballCursor ? { balls, prunedThrough } : { balls })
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

export async function getCommentary(req, res) {
  const raw = req.query.sequences
  const sequences = typeof raw === 'string' && raw.length <= 2048 && /^\d+(,\d+)*$/.test(raw)
    ? raw.split(',').map(Number) : null
  if (raw !== undefined && (!sequences || sequences.length > 64 || sequences.some(seq => !Number.isSafeInteger(seq) || seq < 1))) {
    return res.status(400).json({ error: 'Enter up to 64 valid delivery sequences.' })
  }
  const { readCommentary } = await import('../db/matchRepository.js')
  const updates = await readCommentary(req.params.id, req.ballCursor, sequences)
  if (updates === null) return res.status(404).json({ error: 'Match not found.' })
  res.json({ updates })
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
  return sendCycleDeliveries(req, res, { completedOnly: true, pageSize: 12 })
}

export async function getCommentaryFeed(req, res) {
  return sendCycleDeliveries(req, res, { completedOnly: false, pageSize: 64 })
}

export async function getInningsSummaries(req, res) {
  const cycle = readCycle(req.params.cycle)
  if (cycle === null) return res.status(400).json({ error: 'Choose a valid match cycle.' })
  const { readInningsSummaries } = await import('../db/inningsSummaryRepository.js')
  const summaries = await readInningsSummaries(req.params.id, cycle)
  if (summaries === null) return res.status(404).json({ error: 'Match cycle not found.' })
  res.json({ summaries })
}

function readCycle(value) {
  const number = Number(value)
  return /^\d+$/.test(value) && Number.isInteger(number) && number > 0 && number <= 2147483647 ? number : null
}

async function sendCycleDeliveries(req, res, options) {
  const cycle = readCycle(req.params.cycle)
  const rawBefore = req.query.before
  const before = rawBefore === undefined ? null : Number(rawBefore)
  if (cycle === null || (before !== null && (typeof rawBefore !== 'string' || !/^\d+$/.test(rawBefore) || !Number.isSafeInteger(before) || before < 1))) {
    return res.status(400).json({ error: 'Choose a valid match cycle and delivery cursor.' })
  }
  const { readCycleDeliveries } = await import('../db/matchRepository.js')
  const data = await readCycleDeliveries(req.params.id, cycle, before, options)
  if (!data) return res.status(404).json({ error: options.completedOnly ? 'Completed match not found.' : 'Match not found.' })
  res.json(data)
}
