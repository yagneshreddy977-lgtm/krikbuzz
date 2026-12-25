import { hashPassword, matchesPassword } from '../utils/passwordUtils.js'
import { signToken } from '../utils/jwtUtils.js'

export async function signup(req, res) {
  const { pool } = await import('../db/databasePool.js')
  const { email, name, password } = req.credentials
  const hash = await hashPassword(password)
  // Let PostgreSQL assign the fan role and handle simultaneous signups.
  const { rows: [user] } = await pool.query(
    `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (lower(email)) DO NOTHING RETURNING id, email, name, role`,
    [email, name, hash]
  )
  if (!user) return res.status(409).json({ error: 'Email already registered.' })
  res.status(201).json({ token: signToken(user.id), user })
}

export async function login(req, res) {
  const { pool } = await import('../db/databasePool.js')
  const { email, password } = req.credentials
  const { rows: [account] } = await pool.query(
    'SELECT id, email, name, role, password_hash FROM users WHERE lower(email) = $1', [email]
  )
  if (!await matchesPassword(password, account?.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' })
  }
  const { id, name, role } = account
  res.json({ token: signToken(id), user: { id, email: account.email, name, role } })
}

export function getCurrentUser(req, res) {
  res.json({ user: req.user })
}
