export function validateBallCursor(req, res, next) {
  const since = req.query.since ?? '0'
  if (typeof since !== 'string' || !/^\d+$/.test(since) || !Number.isSafeInteger(Number(since))) {
    return res.status(400).json({ error: 'Enter a non-negative delivery sequence.' })
  }
  req.ballCursor = Number(since)
  next()
}
