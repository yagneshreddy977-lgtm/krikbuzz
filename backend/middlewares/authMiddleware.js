import { verifyToken } from '../utils/jwtUtils.js'

export async function readUserForToken(token) {
  if (!token) return null
  let id
  try {
    id = verifyToken(token)
  } catch {
    return null
  }

  // Read the current role so a removed admin loses access immediately.
  const { pool } = await import('../db/databasePool.js')
  const { rows: [user] } = await pool.query(
    'SELECT id, email, name, role FROM users WHERE id = $1', [id]
  )
  return user ?? null
}

export async function requireUser(req, res, next) {
  const token = req.get('Authorization')?.match(/^Bearer +([^\s]+)$/i)?.[1]
  const user = await readUserForToken(token)
  if (!user) return res.set('WWW-Authenticate', 'Bearer')
    .status(401).json({ error: 'Sign in to continue.' })
  req.user = user
  next()
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' })
  }
  next()
}
