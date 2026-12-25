import { pool } from './databasePool.js'
import { inTransaction } from './transaction.js'

export async function readModerationLog(matchId) {
  const { rows } = await pool.query(`SELECT actions.id::text AS id, actions.message_id::text AS "messageId",
    users.name AS moderator, actions.action, actions.reason, actions.created_at AS "createdAt"
    FROM chat_moderation_actions AS actions JOIN users ON users.id = actions.moderator_id
    WHERE actions.match_id=$1 ORDER BY actions.id DESC LIMIT 40`, [matchId])
  return rows
}

export async function moderateMessage(matchId, moderatorId, { messageId, action, reason }) {
  return inTransaction(async client => {
    const { rows: [message] } = await client.query(`SELECT removed_at FROM chat_messages
      WHERE match_id=$1 AND id=$2 FOR UPDATE`, [matchId, messageId])
    if (!message) return { status: 404, error: 'Message not found.' }
    const removing = action === 'remove'
    if (Boolean(message.removed_at) === removing) return { status: 409, error: 'The message is already in that state.' }
    await client.query(`UPDATE chat_messages SET removed_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END
      WHERE match_id=$1 AND id=$2`, [matchId, messageId, removing])
    await client.query(`INSERT INTO chat_moderation_actions (match_id, message_id, moderator_id, action, reason)
      VALUES ($1,$2,$3,$4,$5)`, [matchId, messageId, moderatorId, action, reason])
    return { status: 200, messageId, removed: removing }
  })
}
