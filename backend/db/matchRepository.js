import { pool } from './databasePool.js'
import { createMatch, recordDelivery } from '../services/cricket/cricketScoring.js'
import { getInningsScore } from '../services/cricket/scoreInnings.js'
import { scorecardInnings } from '../services/cricket/scorecard.js'
import { simulateDelivery } from '../services/cricket/simulateDelivery.js'
import { nextDeliveryPhase, nextDeliveryTime } from '../services/cricket/demoPacing.js'
import { settleOverPredictions } from './predictionRepository.js'
import { readOpeningCycle } from './matchCycleRepository.js'
import { describeDelivery } from '../services/cricket/ballCommentary.js'
import { modelEnabled } from '../services/ai/modelClient.js'
import { ballChanges } from '../websocket/ballChanges.js'

const columns = `balls.*, batter.name AS batter_name, bowler.name AS bowler_name`
const ballJoins = `FROM balls JOIN players batter ON batter.id = balls.batter_id
  JOIN players bowler ON bowler.id = balls.bowler_id`
function toBall(row) {
  const { matchResult = null, nextPhase, ...scoreAfter } = row.score_after
  const ball = {
    type: 'ball', matchId: row.match_id, seq: Number(row.seq), cycle: row.cycle,
    innings: row.innings, inningsEnded: nextPhase === 'innings' || nextPhase === 'match',
    over: row.over_number, ball: row.ball_number,
    batterId: row.batter_id, bowlerId: row.bowler_id,
    batter: row.batter_name, bowler: row.bowler_name,
    runs: row.bat_runs, extras: row.extras, extraType: row.extra_type,
    isLegal: row.is_legal, isWicket: row.is_wicket, dismissal: row.dismissal,
    boundary: row.boundary, commentary: row.commentary, scoreAfter, result: matchResult,
    createdAt: row.created_at, nextDelivery: nextDeliveryTime(nextPhase, row.created_at)
  }
  return {
    ...ball, commentary: row.ai_commentary ?? ball.commentary ?? describeDelivery(ball),
    commentarySource: row.ai_commentary ? 'ai' : row.commentary_due_at ? 'pending' : 'rules'
  }
}

export async function readCommentary(matchId, since, sequences = null) {
  const { rows } = await pool.query(`SELECT recent.*
    FROM matches LEFT JOIN LATERAL (
      SELECT seq, commentary, ai_commentary, commentary_due_at
      FROM balls WHERE match_id=matches.id AND seq > $2 AND ($3::bigint[] IS NULL OR seq=ANY($3))
      ORDER BY seq DESC LIMIT $4
    ) AS recent ON true
    WHERE matches.id=$1 ORDER BY recent.seq DESC`, [matchId, since, sequences, sequences?.length ?? 20])
  if (!rows.length) return null
  if (rows[0].seq === null) return []
  return rows.map(row => ({
    seq: Number(row.seq), commentary: row.ai_commentary ?? row.commentary,
    commentarySource: row.ai_commentary ? 'ai' : row.commentary_due_at ? 'pending' : 'rules'
  }))
}

export async function listMatches() {
  const { rows } = await pool.query(`SELECT matches.*, a.name AS name_a, b.name AS name_b
    FROM matches JOIN teams a ON a.id = team_a JOIN teams b ON b.id = team_b ORDER BY matches.id`)
  return rows.map(row => {
    const state = row.scoring_state
    const phase = nextDeliveryPhase(state?.match)
    const nextDelivery = row.simulation_enabled ? nextDeliveryTime(phase, row.last_delivery_at) : null
    const innings = state?.match.innings.at(nextDelivery?.phase === 'innings' ? -2 : -1)
    return {
      id: row.id, overs: row.overs, lastSeq: Number(row.last_seq),
      scheduledAt: row.scheduled_at, simulated: row.simulation_enabled,
      teams: [{ id: row.team_a, name: row.name_a }, { id: row.team_b, name: row.name_b }],
      cycle: state?.cycle ?? null, innings: innings?.number ?? null,
      battingTeamId: innings?.battingTeamId ?? null,
      score: innings ? getInningsScore(innings, state.match.ballLimit) : null,
      inningsScores: state?.match.innings.map(item => ({
        teamId: item.battingTeamId, ...getInningsScore(item, state.match.ballLimit)
      })) ?? [],
      result: state?.match.result ?? null, lastDeliveryAt: row.last_delivery_at, nextDelivery
    }
  })
}

export async function listDueSimulatedMatchIds(pacing, { includeUnscheduledNew = true } = {}) {
  const { rows } = await pool.query(`SELECT matches.id FROM matches
    LEFT JOIN balls AS latest ON latest.match_id = matches.id AND latest.seq = matches.last_seq
    WHERE matches.simulation_enabled
      AND (matches.scheduled_at IS NULL OR matches.scheduled_at <= statement_timestamp())
      AND ($1 OR matches.last_seq > 0 OR matches.scheduled_at IS NOT NULL)
      AND (matches.last_delivery_at IS NULL OR matches.last_delivery_at <= statement_timestamp() -
        (CASE latest.score_after->>'nextPhase'
          WHEN 'over' THEN $3::integer
          WHEN 'innings' THEN $4::integer
          WHEN 'match' THEN $5::integer
          ELSE $2::integer
        END) * interval '1 millisecond')`, [includeUnscheduledNew, pacing.ball, pacing.over, pacing.innings, pacing.match])
  return rows.map(row => row.id)
}

export async function readBalls(matchId, since) {
  const client = await pool.connect()
  try {
    const match = await client.query('SELECT 1 FROM matches WHERE id = $1', [matchId])
    if (!match.rowCount) return null
    const { rows } = await client.query(`SELECT ${columns} ${ballJoins}
      WHERE balls.match_id = $1 AND balls.seq > $2 ORDER BY balls.seq`, [matchId, since])
    return rows.map(toBall)
  } finally {
    client.release()
  }
}

export async function getMatchSequence(matchId) {
  const { rows: [match] } = await pool.query('SELECT last_seq FROM matches WHERE id = $1', [matchId])
  return match ? Number(match.last_seq) : null
}

export async function getPrunedThrough(matchId) {
  const { rows: [row] } = await pool.query(`SELECT pruned_through FROM match_cycles
    WHERE match_id = $1 AND pruned_through IS NOT NULL ORDER BY pruned_through DESC LIMIT 1`, [matchId])
  return Number(row?.pruned_through ?? 0)
}

export async function readOverTotals(matchId) {
  const { rows: [row] } = await pool.query(`SELECT matches.last_seq,
    (matches.scoring_state->>'cycle')::int AS cycle, COALESCE((
      SELECT jsonb_agg(totals ORDER BY totals.innings, totals.over)
      FROM (
        SELECT innings, over_number AS over, sum(bat_runs + extras) AS runs,
          count(*) FILTER (WHERE is_legal) AS "legalBalls",
          count(*) FILTER (WHERE is_wicket) AS wickets
        FROM balls
        WHERE match_id = matches.id AND cycle = (matches.scoring_state->>'cycle')::int
        GROUP BY innings, over_number
      ) AS totals
    ), '[]'::jsonb) AS overs
    FROM matches WHERE id = $1`, [matchId])
  return row ? { cycle: row.cycle, lastSeq: Number(row.last_seq), overs: row.overs } : null
}

export async function readMatchHistory(matchId) {
  const { rows: [match] } = await pool.query(`SELECT COALESCE((
    SELECT jsonb_agg(completed ORDER BY completed.cycle DESC) FROM (
      SELECT cycles.cycle, cycles.ended_at AS "endedAt", cycles.pruned_through IS NULL AS "deliveriesAvailable",
        cycles.final_scorecard AS scorecard,
        (SELECT jsonb_agg(jsonb_build_object('number', innings.innings, 'teamId', innings.batting_team,
          'runs', innings.runs, 'wickets', innings.wickets, 'legalBalls', innings.legal_balls)
          ORDER BY innings.innings)
         FROM innings WHERE innings.match_id = cycles.match_id AND innings.cycle = cycles.cycle) AS innings,
        COALESCE(cycles.final_result, (SELECT score_after->'matchResult' FROM balls WHERE balls.match_id = cycles.match_id
          AND balls.cycle = cycles.cycle ORDER BY seq DESC LIMIT 1)) AS result
      FROM match_cycles AS cycles WHERE cycles.match_id = matches.id AND cycles.ended_at IS NOT NULL
      ORDER BY cycles.cycle DESC LIMIT 12
    ) AS completed
  ), '[]'::jsonb) AS history FROM matches WHERE matches.id = $1`, [matchId])
  return match?.history ?? null
}

export async function readCycleDeliveries(matchId, cycle, before, { completedOnly = true, pageSize = 12 } = {}) {
  const { rows } = await pool.query(`SELECT cycles.pruned_through, page.* FROM match_cycles AS cycles
    LEFT JOIN LATERAL (SELECT ${columns} ${ballJoins}
      WHERE balls.match_id=$1 AND balls.cycle=$2 AND ($3::bigint IS NULL OR balls.seq < $3)
      ORDER BY balls.seq DESC LIMIT $4) AS page ON true
    WHERE cycles.match_id=$1 AND cycles.cycle=$2 AND (NOT $5 OR cycles.ended_at IS NOT NULL)
    ORDER BY page.seq DESC`, [matchId, cycle, before, pageSize + 1, completedOnly])
  if (!rows.length) return null
  if (rows[0].pruned_through !== null) return { balls: [], nextBefore: null, deliveriesExpired: true }
  const deliveries = rows.filter(row => row.seq !== null)
  const balls = deliveries.slice(0, pageSize).map(toBall)
  return { balls, nextBefore: deliveries.length > balls.length ? balls.at(-1).seq : null }
}

export async function readScorecard(matchId) {
  const { rows: [row] } = await pool.query(`SELECT last_seq, scoring_state,
    jsonb_build_object(matches.team_a, a.name, matches.team_b, b.name) AS teams,
    (SELECT to_jsonb(overs) FROM (
      SELECT innings, over_number AS over, sum(bat_runs + extras) AS runs
      FROM balls WHERE match_id = matches.id AND cycle = (matches.scoring_state->>'cycle')::int
      GROUP BY innings, over_number HAVING count(*) FILTER (WHERE is_legal) = 6
      ORDER BY innings DESC, over_number DESC LIMIT 1
    ) AS overs) AS last_over,
    (SELECT jsonb_object_agg(players.id, players.name) FROM players
      WHERE players.team_id IN (matches.team_a, matches.team_b)) AS names
    FROM matches JOIN teams a ON a.id = matches.team_a JOIN teams b ON b.id = matches.team_b
    WHERE matches.id = $1`, [matchId])
  if (!row) return null
  const state = row.scoring_state
  return {
    cycle: state?.cycle ?? null,
    lastSeq: Number(row.last_seq),
    teams: row.teams,
    lastCompletedOver: row.last_over,
    innings: state ? scorecardInnings(state.match, row.names ?? {}) : []
  }
}

export async function readBallBatch(matchId, since, through) {
  const { rows } = await pool.query(`SELECT ${columns} ${ballJoins}
    WHERE balls.match_id = $1 AND balls.seq > $2 AND balls.seq <= $3
    ORDER BY balls.seq LIMIT 128`, [matchId, since, through])
  return rows.map(toBall)
}

export async function advanceMatch(matchId, { minimumDelay = 0, pacing, outcome = simulateDelivery } = {}) {
  const client = await pool.connect()
  let ball
  try {
    await client.query('BEGIN')
    // Serialize the timer and admin requests on the match row.
    const { rows: [row] } = await client.query('SELECT * FROM matches WHERE id = $1 FOR UPDATE', [matchId])
    if (!row) {
      await client.query('COMMIT')
      return null
    }
    const delay = pacing ? pacing[nextDeliveryPhase(row.scoring_state?.match)] : minimumDelay
    if (delay > 0 && row.last_delivery_at) {
      const { rows: [timing] } = await client.query(
        "SELECT clock_timestamp() >= $1::timestamptz + $2 * interval '1 millisecond' AS due",
        [row.last_delivery_at, delay]
      )
      if (!timing.due) {
        await client.query('COMMIT')
        return null
      }
    }
    const active = await getActiveMatch(client, row)
    const delivery = recordDelivery(active.match, outcome(active.match))
    const seq = Number(row.last_seq) + 1
    if (!Number.isSafeInteger(seq)) throw Error('Delivery sequence exceeds the supported range')
    ball = await saveDelivery(client, row.id, seq, active.cycle, delivery, modelEnabled())
    await settleOverPredictions(client, row.id, active.cycle, delivery)
    await client.query(`UPDATE matches SET last_seq = $2, scoring_state = $3,
      last_delivery_at = $4 WHERE id = $1`, [
      row.id, seq, { cycle: active.cycle, match: delivery.match }, ball.createdAt
    ])
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
  ballChanges.emit('ball', ball)
  return ball
}

async function getActiveMatch(client, row) {
  if (row.scoring_state && !row.scoring_state.match.result) return row.scoring_state
  const cycle = await readOpeningCycle(client, row.id)
  const { match } = await createCycleScore(client, row)
  await client.query(`INSERT INTO match_cycles (match_id, cycle, started_at) VALUES ($1,$2,clock_timestamp())
    ON CONFLICT (match_id, cycle) DO UPDATE SET started_at=EXCLUDED.started_at
    WHERE match_cycles.started_at IS NULL`, [row.id, cycle])
  return { cycle, match }
}

export async function createCycleScore(client, { team_a, team_b, overs }) {
  const { rows } = await client.query(`SELECT id, team_id, name FROM players
    WHERE team_id IN ($1, $2) ORDER BY id`, [team_a, team_b])
  const roster = id => ({ id, playerIds: rows.filter(player => player.team_id === id).map(player => player.id) })
  return {
    match: createMatch({ battingFirst: roster(team_a), bowlingFirst: roster(team_b), overs }),
    names: Object.fromEntries(rows.map(player => [player.id, player.name]))
  }
}

async function saveDelivery(client, matchId, seq, cycle, { match, ball, result }, queueCommentary) {
  // Save the next innings too when the first innings finishes on this ball.
  for (const innings of match.innings.slice(ball.innings - 1)) {
    await client.query(`INSERT INTO innings
      (match_id, cycle, innings, batting_team, runs, wickets, legal_balls, ended_at, summary_due_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $8 THEN clock_timestamp() END, CASE WHEN $8 THEN clock_timestamp() END)
      ON CONFLICT (match_id, cycle, innings) DO UPDATE SET
      runs = EXCLUDED.runs, wickets = EXCLUDED.wickets, legal_balls = EXCLUDED.legal_balls,
      summary_due_at = CASE WHEN innings.ended_at IS NULL THEN EXCLUDED.summary_due_at ELSE innings.summary_due_at END,
      ended_at = COALESCE(innings.ended_at, EXCLUDED.ended_at)`, [
      matchId, cycle, innings.number, innings.battingTeamId, innings.runs,
      innings.wickets, innings.legalBalls, Boolean(innings.endReason)
    ])
  }

  const { rows: [saved] } = await client.query(`WITH saved AS (
    INSERT INTO balls (match_id, seq, cycle, innings, over_number, ball_number, batter_id, bowler_id,
      bat_runs, extras, extra_type, boundary, dismissal, is_wicket, score_after, commentary, created_at, commentary_due_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,clock_timestamp(),
      CASE WHEN $17 THEN clock_timestamp() ELSE NULL END) RETURNING *
  )
  SELECT saved.*, batter.name AS batter_name, bowler.name AS bowler_name
  FROM saved JOIN players batter ON batter.id = saved.batter_id
    JOIN players bowler ON bowler.id = saved.bowler_id`, [
    matchId, seq, cycle, ball.innings, ball.over, ball.ball, ball.batterId, ball.bowlerId,
    ball.batRuns, ball.extras, ball.extraType, ball.boundary, ball.dismissal, ball.isWicket,
    { ...ball.scoreAfter, matchResult: result, nextPhase: nextDeliveryPhase(match) },
    describeDelivery({ ...ball, runs: ball.batRuns }), queueCommentary
  ])
  if (result) {
    const { rows: [players] } = await client.query(`SELECT jsonb_object_agg(id, name) AS names
      FROM players WHERE team_id IN ($1, $2)`, match.teams.map(team => team.id))
    await client.query(`UPDATE match_cycles SET ended_at = clock_timestamp(), final_result = $3, final_scorecard = $4
      WHERE match_id = $1 AND cycle = $2`,
    [matchId, cycle, result, JSON.stringify(scorecardInnings(match, players.names ?? {}))])
  }
  return toBall(saved)
}
