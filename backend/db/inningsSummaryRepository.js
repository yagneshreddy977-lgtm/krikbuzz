import { pool } from './databasePool.js'
import { scorecardSummary, summaryOptions } from '../services/ai/inningsSummary.js'

export async function readInningsFacts(matchId, cycle, innings) {
  const { rows: [facts] } = await pool.query(`WITH deliveries AS (
    SELECT batter_id, over_number, bat_runs, extra_type, extras, boundary FROM balls
    WHERE match_id=$1 AND cycle=$2 AND innings=$3
  )
  SELECT teams.name AS team, innings.runs, innings.wickets, innings.legal_balls,
    (SELECT jsonb_build_object('name', players.name, 'runs', sum(deliveries.bat_runs),
      'balls', count(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide'))
      FROM deliveries JOIN players ON deliveries.batter_id=players.id
      GROUP BY players.id HAVING sum(deliveries.bat_runs) > 0
      ORDER BY sum(deliveries.bat_runs) DESC, players.name, players.id LIMIT 1) AS top_batter,
    (SELECT jsonb_build_object('number', over_number, 'runs', sum(bat_runs + extras))
      FROM deliveries GROUP BY over_number
      ORDER BY sum(bat_runs + extras) DESC, over_number LIMIT 1) AS best_over,
    totals.fours, totals.sixes, totals.extras
  FROM innings JOIN teams ON teams.id=innings.batting_team
  CROSS JOIN (SELECT count(*) FILTER (WHERE boundary=4)::int AS fours,
    count(*) FILTER (WHERE boundary=6)::int AS sixes, COALESCE(sum(extras), 0)::int AS extras FROM deliveries) totals
  WHERE innings.match_id=$1 AND innings.cycle=$2 AND innings.innings=$3 AND innings.ended_at IS NOT NULL`,
  [matchId, cycle, innings])
  return facts ?? null
}

export async function readInningsSummaries(matchId, cycle) {
  const { rows } = await pool.query(`SELECT innings.innings, innings.summary, innings.summary_due_at IS NOT NULL AS pending,
    match_cycles.pruned_through
    FROM match_cycles LEFT JOIN innings ON innings.match_id=match_cycles.match_id AND innings.cycle=match_cycles.cycle
      AND innings.ended_at IS NOT NULL
    WHERE match_cycles.match_id=$1 AND match_cycles.cycle=$2 ORDER BY innings.innings`, [matchId, cycle])
  if (!rows.length) return null
  if (rows[0].pruned_through !== null) return []
  return Promise.all(rows.filter(row => row.innings !== null).map(async row => {
    let summary = row.summary
    if (!summary && !row.pending) {
      const facts = await readInningsFacts(matchId, cycle, row.innings)
      if (facts) summary = scorecardSummary(summaryOptions(facts))
    }
    return { innings: row.innings, pending: row.pending, ...summary }
  }))
}

export async function claimInningsSummary(matchId) {
  const { rows: [job] } = await pool.query(`WITH next_job AS (
    SELECT match_id, cycle, innings FROM innings WHERE summary_due_at <= clock_timestamp()
      AND ($1::text IS NULL OR match_id=$1)
    ORDER BY summary_due_at LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE innings SET summary_due_at=clock_timestamp() + interval '30 seconds'
    FROM next_job WHERE (innings.match_id, innings.cycle, innings.innings)=(next_job.match_id, next_job.cycle, next_job.innings)
    RETURNING innings.match_id, innings.cycle, innings.innings, innings.summary_due_at::text AS lease`, [matchId])
  return job ?? null
}

export async function writeInningsSummary(job, summary, { pending = false } = {}) {
  await pool.query(`UPDATE innings SET summary=$4, summary_due_at=CASE WHEN $5 THEN summary_due_at ELSE NULL END
    WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND summary_due_at=$6::timestamptz`,
  [job.match_id, job.cycle, job.innings, summary, pending, job.lease])
}
