import { pool } from './databasePool.js'
import { inTransaction } from './transaction.js'
import { buckets, predictionWindow, runsBucket } from '../services/cricket/predictionRules.js'

export async function readPredictionWindow(matchId) {
  const { rows: [match] } = await pool.query('SELECT scoring_state FROM matches WHERE id = $1', [matchId])
  return match ? { window: predictionWindow(match.scoring_state) } : null
}

export async function readLeaderboard(matchId, recentOnly = false) {
  const { rows: [match] } = await pool.query(`SELECT matches.id, COALESCE((
    SELECT jsonb_agg(entry ORDER BY entry.points DESC, entry.correct DESC, entry.name, entry."userId")
    FROM (
      SELECT users.id AS "userId", users.name, sum(predictions.points) AS points,
        count(*) FILTER (WHERE predictions.points = 10) AS correct, count(*) AS scored
      FROM predictions JOIN users ON users.id = predictions.user_id
      WHERE predictions.match_id = matches.id AND predictions.points IS NOT NULL
        AND (NOT $2 OR predictions.created_at >= now() - interval '30 days')
      GROUP BY users.id
      ORDER BY points DESC, correct DESC, users.name, users.id LIMIT 20
    ) AS entry
  ), '[]'::jsonb) AS leaderboard FROM matches WHERE matches.id = $1`, [matchId, recentOnly])
  return match?.leaderboard ?? null
}

export async function readFanPredictions(matchId, userId) {
  const { rows } = await pool.query(`SELECT cycle, innings, over_number AS over, bucket, points,
    settled_runs AS "settledRuns", voided_at IS NOT NULL AS voided
    FROM predictions WHERE match_id = $1 AND user_id = $2
    ORDER BY cycle DESC, innings DESC, over_number DESC LIMIT 20`, [matchId, userId])
  return rows
}

export async function submitPrediction(matchId, userId, prediction) {
  return inTransaction(async client => {
    const { rows: [match] } = await client.query('SELECT scoring_state FROM matches WHERE id = $1 FOR UPDATE', [matchId])
    if (!match) return { status: 404, error: 'Match not found.' }
    const window = predictionWindow(match.scoring_state)
    if (!window || window.cycle !== prediction.cycle || window.innings !== prediction.innings || window.over !== prediction.over) {
      return { status: 409, error: 'That over is closed for predictions.' }
    }
    const { rowCount } = await client.query(`INSERT INTO predictions (match_id, cycle, innings, over_number, user_id, bucket)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
    [matchId, prediction.cycle, prediction.innings, prediction.over, userId, prediction.bucket])
    if (!rowCount) return { status: 409, error: 'You already predicted this over.' }
    return { status: 201, prediction }
  })
}

export async function settleOverPredictions(client, matchId, cycle, delivery) {
  const { ball, overResult, inningsEnded } = delivery
  if (overResult) {
    await client.query(`UPDATE predictions SET settled_runs = $5, points = CASE
      WHEN bucket = $6 THEN 10
      WHEN abs(array_position($7::text[], bucket) - array_position($7::text[], $6)) = 1 THEN 3
      ELSE 0 END
      WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over_number=$4 AND points IS NULL AND voided_at IS NULL`,
    [matchId, cycle, ball.innings, overResult.over, overResult.runs, runsBucket(overResult.runs), buckets])
  }
  if (inningsEnded) {
    await client.query(`UPDATE predictions SET voided_at = clock_timestamp()
      WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND points IS NULL AND voided_at IS NULL`,
    [matchId, cycle, ball.innings])
  }
}
