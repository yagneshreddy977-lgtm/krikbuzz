import express from 'express'
import { auth } from './auth/authRoutes.js'
import { requireUser, requireAdmin } from './auth/authMiddleware.js'

export const app = express()
app.disable('x-powered-by')
app.use(express.json())
app.use('/api/auth', auth)
app.get('/api/auth/me', requireUser, (req, res) => res.json({ user: req.user }))
app.get('/api/admin/status', requireUser, requireAdmin, (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ status: 'ok' })
})

// The match simulator will supply the handler in Layer 5.
app.post('/api/matches/:id/simulate', requireUser, requireAdmin, (_req, res) => {
  res.status(501).json({ error: 'The simulator is not available yet.' })
})
app.get('/api/health', (_req, res) => {
  // Always check the running server instead of using a saved response.
  res.set('Cache-Control', 'no-store').json({ status: 'ok' })
})

// Keep the required API health check independent of database readiness.
app.get('/api/ready', async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    const { pool } = await import('./db/databasePool.js')
    await pool.query('SELECT 1 FROM users, balls, predictions, chat_messages LIMIT 0')
    res.json({ status: 'ok' })
  } catch {
    res.status(503).json({ status: 'unavailable' })
  }
})

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: 'Invalid request body.' })
  }
  console.error('Request failed', error.code || error.name)
  res.status(500).json({ error: 'Unable to complete the request.' })
})
