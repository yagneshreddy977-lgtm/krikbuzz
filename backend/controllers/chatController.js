export async function getChat(req, res) {
  const { readChat } = await import('../db/chatRepository.js')
  const messages = await readChat(req.params.id)
  if (!messages) return res.status(404).json({ error: 'Match not found.' })
  res.json({ messages })
}

export async function sendChat(req, res) {
  const body = typeof req.body?.message === 'string' ? req.body.message.trim() : ''
  if (!body || body.length > 280 || body.includes('\0')) {
    return res.status(400).json({ error: 'Enter a message between 1 and 280 characters.' })
  }
  const { postChat } = await import('../db/chatRepository.js')
  const { status, retryAfter, ...data } = await postChat(req.params.id, req.user, body)
  if (retryAfter) res.set('Retry-After', String(retryAfter))
  res.status(status).json(data)
}
