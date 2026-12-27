import { buckets } from '../services/cricket/predictionRules.js'

export async function getPredictionWindow(req, res) {
  const { readPredictionWindow } = await import('../db/predictionRepository.js')
  const data = await readPredictionWindow(req.params.id)
  if (!data) return res.status(404).json({ error: 'Match not found.' })
  res.json(data)
}

export async function getLeaderboard(req, res) {
  const { readLeaderboard } = await import('../db/predictionRepository.js')
  const leaderboard = await readLeaderboard(req.params.id, req.query.period === 'recent')
  if (!leaderboard) return res.status(404).json({ error: 'Match not found.' })
  res.json({ leaderboard })
}

export async function getFanPredictions(req, res) {
  const { readFanPredictions } = await import('../db/predictionRepository.js')
  res.json({ predictions: await readFanPredictions(req.params.id, req.user.id) })
}

export async function postPrediction(req, res) {
  const { cycle, innings, over, bucket } = req.body ?? {}
  if ((cycle !== undefined && (!Number.isSafeInteger(cycle) || cycle < 1))
    || !Number.isSafeInteger(over) || over < 1
    || ![1, 2].includes(innings) || !buckets.includes(bucket)) {
    return res.status(400).json({ error: 'Choose a valid over and runs range.' })
  }
  const { submitPrediction } = await import('../db/predictionRepository.js')
  const { status, ...data } = await submitPrediction(req.params.id, req.user.id, { cycle, innings, over, bucket })
  res.status(status).json(data)
}
