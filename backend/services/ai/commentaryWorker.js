import { modelAvailable, modelEnabled } from './modelClient.js'
import { chooseCommentaryStyles, renderCommentary, validCommentaryStyles } from './commentary.js'

export function startCommentaryWorker({ matchId = null, shouldRun = () => true } = {}) {
  if (!modelEnabled()) return () => {}
  const model = process.env.AI_MODEL.trim()
  let styles
  let nextStyleCheck = 0
  let busy = false
  async function tick() {
    if (busy || !shouldRun() || (!styles && Date.now() < nextStyleCheck)) return
    busy = true
    try {
      const { pool } = await import('../../db/databasePool.js')
      if (!styles) {
        nextStyleCheck = Date.now() + 15_000
        styles = await loadStyles(pool, model)
        if (!styles) return
      }
      const { rows } = await pool.query(`WITH ready AS (
        SELECT match_id, seq FROM balls WHERE commentary_due_at <= clock_timestamp()
          AND ($1::text IS NULL OR match_id = $1)
        ORDER BY commentary_due_at FOR UPDATE SKIP LOCKED LIMIT 120
      ), claimed AS (
        UPDATE balls SET commentary_attempts = commentary_attempts + 1,
          commentary_due_at = clock_timestamp() + interval '45 seconds'
        FROM ready WHERE balls.match_id = ready.match_id AND balls.seq = ready.seq
        RETURNING balls.*
      )
      SELECT claimed.*, batter.name AS batter, bowler.name AS bowler FROM claimed
      JOIN players batter ON batter.id = claimed.batter_id
      JOIN players bowler ON bowler.id = claimed.bowler_id`, [matchId])
      if (!rows.length) return
      const processed = rows.map(row => ({
        match_id: row.match_id, seq: row.seq, attempt: row.commentary_attempts, line: renderCommentary(row, styles)
      }))
      await pool.query(`UPDATE balls SET ai_commentary=processed.line, commentary_due_at=NULL
        FROM jsonb_to_recordset($1::jsonb) AS processed(match_id text, seq bigint, attempt integer, line text)
        WHERE balls.match_id=processed.match_id AND balls.seq=processed.seq AND commentary_attempts=processed.attempt`,
      [JSON.stringify(processed)])
    } catch (error) {
      console.error('Commentary worker could not process deliveries:', error.code || error.name)
    } finally {
      busy = false
    }
  }
  const timer = setInterval(tick, 600)
  timer.unref()
  return () => clearInterval(timer)
}

async function loadStyles(pool, model) {
  const { rows: [cached] } = await pool.query('SELECT choices FROM commentary_styles WHERE model=$1', [model])
  if (validCommentaryStyles(cached?.choices)) return cached.choices
  if (!modelAvailable()) return null
  let styles
  try { styles = await chooseCommentaryStyles() } catch { return null }
  if (!styles) return null
  await pool.query(`INSERT INTO commentary_styles (model, choices) VALUES ($1, $2)
    ON CONFLICT (model) DO UPDATE SET choices=EXCLUDED.choices`, [model, styles])
  return styles
}
