export function getHealth(_req, res) {
  res.json({ status: 'ok' })
}

// Keep the required API health check independent of database readiness.
export async function getReadiness(_req, res) {
  try {
    const { pool } = await import('../db/databasePool.js')
    await pool.query('SELECT 1 FROM users, balls, predictions, chat_messages LIMIT 0')
    res.json({ status: 'ok' })
  } catch {
    res.status(503).json({ status: 'unavailable' })
  }
}
