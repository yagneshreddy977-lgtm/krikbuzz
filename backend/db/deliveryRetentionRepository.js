import { inTransaction } from './transaction.js'
import { createCycleScore } from './matchRepository.js'
import { recordDelivery } from '../services/cricket/cricketScoring.js'
import { scorecardInnings } from '../services/cricket/scorecard.js'

export async function pruneCompletedDeliveries({ matchId = null } = {}) {
  return inTransaction(async client => {
    // Only one replica prunes at a time. Work from the oldest cycles to keep replay contiguous.
    const { rows: [lock] } = await client.query('SELECT pg_try_advisory_xact_lock(524183) AS acquired')
    if (!lock.acquired) return 0
    const { rows: cycles } = await client.query(`SELECT cycles.*, matches.team_a, matches.team_b, matches.overs
      FROM match_cycles AS cycles JOIN matches ON matches.id = cycles.match_id
      WHERE cycles.ended_at <= statement_timestamp() - interval '15 minutes'
        AND cycles.pruned_through IS NULL AND ($1::text IS NULL OR cycles.match_id = $1)
      ORDER BY cycles.ended_at, cycles.match_id, cycles.cycle LIMIT 12`, [matchId])
    for (const cycle of cycles) {
      const key = [cycle.match_id, cycle.cycle]
      const final = cycle.final_scorecard
        ? { scorecard: cycle.final_scorecard, result: cycle.final_result }
        : await rebuildFinalScorecard(client, cycle, key)
      const { rows: [removed] } = await client.query(`WITH removed AS (
        DELETE FROM balls WHERE match_id=$1 AND cycle=$2 RETURNING seq
      ) SELECT COALESCE(max(seq), 0) AS last_seq FROM removed`, key)
      await client.query(`UPDATE match_cycles SET final_scorecard=$3, final_result=$4, pruned_through=$5
        WHERE match_id=$1 AND cycle=$2`,
      [...key, final.scorecard && JSON.stringify(final.scorecard), final.result, removed.last_seq])
      await client.query(`UPDATE innings SET summary=NULL, summary_due_at=NULL
        WHERE match_id=$1 AND cycle=$2 AND (summary IS NOT NULL OR summary_due_at IS NOT NULL)`, key)
    }
    return cycles.length
  })
}

async function rebuildFinalScorecard(client, cycle, key) {
  const { rows: deliveries } = await client.query(`SELECT batter_id, bowler_id, bat_runs, extras,
    extra_type, boundary, dismissal, score_after->'matchResult' AS result FROM balls
    WHERE match_id=$1 AND cycle=$2 ORDER BY seq`, key)
  // Early scorecards without deliveries already have their team totals in innings.
  if (!deliveries.length) return { scorecard: null, result: cycle.final_result }
  const starter = await createCycleScore(client, cycle)
  let match = starter.match
  for (const saved of deliveries) {
    if (match.innings.at(-1).strikerId !== saved.batter_id) throw Error('Saved delivery could not be replayed')
    match = recordDelivery(match, {
      bowlerId: saved.bowler_id, batRuns: saved.bat_runs, extras: saved.extras,
      extraType: saved.extra_type, boundary: saved.boundary, dismissal: saved.dismissal
    }).match
  }
  if (!match.result) throw Error('Saved deliveries did not complete the match')
  return { scorecard: scorecardInnings(match, starter.names), result: deliveries.at(-1).result ?? match.result }
}
