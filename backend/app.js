import express from 'express'

export const app = express()
app.disable('x-powered-by')
app.use(express.json())
app.get('/api/health', (_req, res) => {
  // Always check the running server instead of using a saved response.
  res.set('Cache-Control', 'no-store').json({ status: 'ok' })
})

// Keep the required API health check independent of database readiness.
app.get('/api/ready', async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    const { pool } = await import('./db/pool.js')
    await pool.query('SELECT 1 FROM users, balls, predictions, chat_messages LIMIT 0')
    res.json({ status: 'ok' })
  } catch {
    res.status(503).json({ status: 'unavailable' })
  }
})
