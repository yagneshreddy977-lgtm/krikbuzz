import { chatChanges } from '../websocket/chatChanges.js'

export async function getChatModeration(req, res) {
  const { readChat } = await import('../db/chatRepository.js')
  const { readModerationLog } = await import('../db/moderationRepository.js')
  const [messages, actions] = await Promise.all([readChat(req.params.id, true), readModerationLog(req.params.id)])
  if (!messages) return res.status(404).json({ error: 'Match not found.' })
  res.json({ messages, actions })
}

export async function postChatModeration(req, res) {
  const { messageId, action } = req.body ?? {}
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
  if (typeof messageId !== 'string' || !/^[1-9]\d{0,18}$/.test(messageId)
    || BigInt(messageId) > 9223372036854775807n || !['remove', 'restore'].includes(action)
    || !reason || reason.length > 160 || reason.includes('\0')) {
    return res.status(400).json({ error: 'Choose a message, an action and a reason of 1 to 160 characters.' })
  }
  const { moderateMessage } = await import('../db/moderationRepository.js')
  const { status, ...data } = await moderateMessage(req.params.id, req.user.id, { messageId, action, reason })
  if (status === 200) chatChanges.emit('change', req.params.id)
  res.status(status).json(data)
}
