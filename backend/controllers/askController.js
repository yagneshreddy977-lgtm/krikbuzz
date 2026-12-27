import { askMatch } from '../services/ai/askMatch.js'

export async function answerQuestion(req, res) {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : ''
  if (!question || question.length > 240 || question.includes('\0')) {
    return res.status(400).json({ error: 'Enter a question of up to 240 characters.' })
  }
  const { readScorecard } = await import('../db/matchRepository.js')
  const card = await readScorecard(req.params.id)
  if (!card) return res.status(404).json({ error: 'Match not found.' })
  res.json(await askMatch(question, card))
}
