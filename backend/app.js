import express from 'express'

export const app = express()
app.disable('x-powered-by')
app.use(express.json())
app.get('/api/health', (_req, res) => {
  // Always check the running server instead of using a saved response.
  res.set('Cache-Control', 'no-store').json({ status: 'ok' })
})
