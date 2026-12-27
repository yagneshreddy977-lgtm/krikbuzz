import { hashPassword, matchesPassword } from '../utils/passwordUtils.js'
import { sessionDurationSeconds, signToken } from '../utils/jwtUtils.js'
import { readUserForToken } from '../middlewares/authMiddleware.js'

const secure = process.env.NODE_ENV === 'production'
const browserSessionCookie = secure ? '__Secure-krikbuzz-session' : 'krikbuzz-session'
const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/api/auth/session' }

function sendSession(res, user, status = 200) {
  const token = signToken(user.id)
  res.cookie(browserSessionCookie, token, { ...cookieOptions, maxAge: sessionDurationSeconds * 1000 })
    .status(status).json({ token, user })
}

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
  sendSession(res, user, 201)
}

export async function login(req, res) {
  const { pool } = await import('../db/databasePool.js')
  const { email, password } = req.credentials
  const { rows: [account] } = await pool.query(
    'SELECT id, email, name, role, password_hash FROM users WHERE lower(email) = $1', [email]
  )
  if (!await matchesPassword(password, account?.password_hash)) {
    const error = account ? 'Incorrect email or password.' : 'No account found for this email. Create an account first.'
    return res.status(401).json({ error })
  }
  const { id, name, role } = account
  sendSession(res, { id, email: account.email, name, role })
}

export async function getBrowserSession(req, res) {
  const prefix = browserSessionCookie + '='
  const cookie = req.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))
  if (!cookie) return res.status(204).end()

  const token = cookie.slice(prefix.length)
  const user = await readUserForToken(token)
  if (!user) return res.clearCookie(browserSessionCookie, cookieOptions).status(204).end()
  res.json({ token, user })
}

export function clearBrowserSession(_req, res) {
  res.clearCookie(browserSessionCookie, cookieOptions).status(204).end()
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
