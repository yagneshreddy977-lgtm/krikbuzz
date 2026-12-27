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

export async function getMyPredictionAwards(req, res) {
  const { readRecentPredictionAwards } = await import('../db/predictionRepository.js')
  res.json({ awards: await readRecentPredictionAwards(req.user.id) })
}

export async function getMyActivity(req, res) {
  const { pool } = await import('../db/databasePool.js')
  const { rows: [activity] } = await pool.query(`SELECT count(*)::int AS picks,
    count(*) FILTER (WHERE points = 10)::int AS correct, COALESCE(sum(points), 0)::int AS points
    FROM predictions WHERE user_id = $1`, [req.user.id])
  const { rows: recent } = await pool.query(`SELECT predictions.match_id AS "matchId", a.name AS "teamA", b.name AS "teamB",
    predictions.innings, predictions.over_number AS over, predictions.bucket, predictions.points,
    predictions.voided_at IS NOT NULL AS voided
    FROM predictions JOIN matches ON matches.id = predictions.match_id
    JOIN teams a ON a.id = matches.team_a JOIN teams b ON b.id = matches.team_b
    WHERE predictions.user_id=$1 ORDER BY predictions.created_at DESC LIMIT 12`, [req.user.id])
  res.json({ activity, recent })
}
