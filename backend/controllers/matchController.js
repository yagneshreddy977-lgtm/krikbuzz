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

export async function getMatchHistory(req, res) {
  const { readMatchHistory } = await import('../db/matchRepository.js')
  const history = await readMatchHistory(req.params.id)
  if (!history) return res.status(404).json({ error: 'Match not found.' })
  res.json({ history })
}
