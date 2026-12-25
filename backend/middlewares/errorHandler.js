export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error)
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: 'Invalid request body.' })
  }
  console.error('Request failed', error.code || error.name)
  res.status(500).json({ error: 'Unable to complete the request.' })
}
