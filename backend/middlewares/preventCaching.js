export function preventCaching(_req, res, next) {
  res.set('Cache-Control', 'no-store')
  next()
}
