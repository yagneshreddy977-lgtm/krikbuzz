import { pool } from './databasePool.js'
import { inTransaction } from './transaction.js'

export async function readChat(matchId, includeRemoved = false) {
  const { rows: [match] } = await pool.query(`SELECT matches.id, COALESCE((
    SELECT jsonb_agg(message ORDER BY message.id DESC) FROM (
      SELECT chat_messages.id, chat_messages.id::text AS "messageId", users.name,
        chat_messages.body, chat_messages.created_at AS "createdAt", chat_messages.removed_at IS NOT NULL AS removed
      FROM chat_messages JOIN users ON users.id = chat_messages.user_id
      WHERE chat_messages.match_id = matches.id AND (chat_messages.removed_at IS NULL OR $2)
      ORDER BY chat_messages.id DESC LIMIT 40
    ) AS message
  ), '[]'::jsonb) AS messages FROM matches WHERE matches.id = $1`, [matchId, includeRemoved])
  if (!match) return null
  return match.messages.map(({ id: _id, ...message }) => message)
}

export async function postChat(matchId, user, body) {
  return inTransaction(async client => {
    const match = await client.query('SELECT 1 FROM matches WHERE id = $1 FOR KEY SHARE', [matchId])
    if (!match.rowCount) return { status: 404, error: 'Match not found.' }
    const account = await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id])
    if (!account.rowCount) return { status: 401, error: 'Sign in to continue.' }
    // Lock the user across concurrent sends so multiple tabs share one rate limit.
    const { rows: [recent] } = await client.query(`SELECT count(*)::int AS count,
      ceil(extract(epoch FROM (min(created_at) + interval '10 seconds' - statement_timestamp())))::int AS wait
      FROM chat_messages WHERE user_id=$1 AND created_at > statement_timestamp() - interval '10 seconds'`, [user.id])
    if (recent.count >= 5) {
      return { status: 429, error: 'Too many messages. Try again shortly.', retryAfter: Math.max(1, recent.wait) }
    }
    const { rows: [message] } = await client.query(`INSERT INTO chat_messages (match_id, user_id, body, created_at)
      VALUES ($1,$2,$3,statement_timestamp()) RETURNING id::text AS "messageId", body, created_at AS "createdAt"`,
    [matchId, user.id, body])
    return { status: 201, message: { ...message, name: user.name } }
  })
}
