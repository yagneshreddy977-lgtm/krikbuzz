import { screenChat } from '../services/ai/chatScreening.js'
import { chatChanges } from '../websocket/chatChanges.js'

export async function getChat(req, res) {
  const { readChat } = await import('../db/chatRepository.js')
  const messages = await readChat(req.params.id)
  if (!messages) return res.status(404).json({ error: 'Match not found.' })
  res.json({ messages })
}

export async function sendChat(req, res) {
  const content = req.body?.text ?? req.body?.message
  const body = typeof content === 'string' ? content.trim() : ''
  if (!body || body.length > 280 || body.includes('\0')) {
    return res.status(400).json({ error: 'Enter a message between 1 and 280 characters.' })
  }
  const screening = await screenChat(body)
  if (screening === 'block') return res.status(422).json({ error: 'This message was blocked. Keep the chat respectful.' })
  if (screening === 'unavailable') return res.status(503).json({ error: 'Chat screening is temporarily unavailable. Try again shortly.' })
  const { postChat } = await import('../db/chatRepository.js')
  const { status, retryAfter, ...data } = await postChat(req.params.id, req.user, body)
  if (status === 201) chatChanges.emit('change', req.params.id)
  if (retryAfter) res.set('Retry-After', String(retryAfter))
  res.status(status).json(data)
}
