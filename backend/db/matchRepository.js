import { pool } from './databasePool.js'
import { createMatch, recordDelivery } from '../services/cricket/cricketScoring.js'
import { getInningsScore } from '../services/cricket/scoreInnings.js'
import { simulateDelivery } from '../services/cricket/simulateDelivery.js'
import { settleOverPredictions } from './predictionRepository.js'
import { describeDelivery } from '../services/cricket/ballCommentary.js'

const columns = `balls.*, batter.name AS batter_name, bowler.name AS bowler_name`
const ballJoins = `FROM balls JOIN players batter ON batter.id = balls.batter_id
  JOIN players bowler ON bowler.id = balls.bowler_id`
function toBall(row) {
  const { matchResult = null, ...scoreAfter } = row.score_after
  const ball = {
    type: 'ball', matchId: row.match_id, seq: Number(row.seq), cycle: row.cycle,
    innings: row.innings, over: row.over_number, ball: row.ball_number,
    batterId: row.batter_id, bowlerId: row.bowler_id,
    batter: row.batter_name, bowler: row.bowler_name,
    runs: row.bat_runs, extras: row.extras, extraType: row.extra_type,
    isLegal: row.is_legal, isWicket: row.is_wicket, dismissal: row.dismissal,
    boundary: row.boundary, commentary: row.commentary, scoreAfter, result: matchResult,
    createdAt: row.created_at
  }
  return { ...ball, commentary: ball.commentary ?? describeDelivery(ball) }
}

export async function listMatches() {
  const { rows } = await pool.query(`SELECT matches.*, a.name AS name_a, b.name AS name_b
    FROM matches JOIN teams a ON a.id = team_a JOIN teams b ON b.id = team_b ORDER BY matches.id`)
  return rows.map(row => {
    const state = row.scoring_state
    const innings = state?.match.innings.at(-1)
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
      result: state?.match.result ?? null, lastDeliveryAt: row.last_delivery_at
    }
  })
}

export async function listSimulatedMatchIds() {
  const { rows } = await pool.query(`SELECT id FROM matches WHERE simulation_enabled
    AND (scheduled_at IS NULL OR scheduled_at <= clock_timestamp())`)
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
      SELECT cycles.cycle, cycles.ended_at AS "endedAt",
        (SELECT jsonb_agg(jsonb_build_object('number', innings.innings, 'teamId', innings.batting_team,
          'runs', innings.runs, 'wickets', innings.wickets, 'legalBalls', innings.legal_balls)
          ORDER BY innings.innings)
         FROM innings WHERE innings.match_id = cycles.match_id AND innings.cycle = cycles.cycle) AS innings,
        (SELECT score_after->'matchResult' FROM balls WHERE balls.match_id = cycles.match_id
          AND balls.cycle = cycles.cycle ORDER BY innings DESC, over_number DESC, seq DESC LIMIT 1) AS result
      FROM match_cycles AS cycles WHERE cycles.match_id = matches.id AND cycles.ended_at IS NOT NULL
      ORDER BY cycles.cycle DESC LIMIT 12
    ) AS completed
  ), '[]'::jsonb) AS history FROM matches WHERE matches.id = $1`, [matchId])
  return match?.history ?? null
}

export async function readCycleDeliveries(matchId, cycle, before) {
  const exists = await pool.query('SELECT 1 FROM match_cycles WHERE match_id=$1 AND cycle=$2 AND ended_at IS NOT NULL',
    [matchId, cycle])
  if (!exists.rowCount) return null
  const { rows } = await pool.query(`SELECT ${columns} ${ballJoins}
    WHERE balls.match_id=$1 AND balls.cycle=$2 AND ($3::bigint IS NULL OR balls.seq < $3)
    ORDER BY balls.seq DESC LIMIT 13`, [matchId, cycle, before])
  const balls = rows.slice(0, 12).map(toBall)
  return { balls, nextBefore: rows.length > balls.length ? balls.at(-1).seq : null }
}

export async function readScorecard(matchId) {
  const { rows: [row] } = await pool.query(`SELECT last_seq, scoring_state,
    (SELECT jsonb_object_agg(players.id, players.name) FROM players
      WHERE players.team_id IN (matches.team_a, matches.team_b)) AS names
    FROM matches WHERE id = $1`, [matchId])
  if (!row) return null
  const state = row.scoring_state
  return {
    cycle: state?.cycle ?? null,
    lastSeq: Number(row.last_seq),
    innings: state?.match.innings.map(innings => {
      const battingTeam = state.match.teams.find(team => team.id === innings.battingTeamId)
      return {
        number: innings.number,
        teamId: innings.battingTeamId,
        score: getInningsScore(innings, state.match.ballLimit),
        extras: innings.extras,
        batting: battingTeam.playerIds.map(id => ({
          id, name: row.names?.[id] ?? 'Unknown player', ...innings.batting[id],
          didBat: !innings.waitingBatters.includes(id)
        })),
        bowling: Object.entries(innings.bowling)
          .filter(([, player]) => player.legalBalls || player.runs || player.wickets)
          .map(([id, player]) => ({ id, name: row.names?.[id] ?? 'Unknown player', ...player }))
      }
    }) ?? []
  }
}

export async function readBallBatch(matchId, since, through) {
  const { rows } = await pool.query(`SELECT ${columns} ${ballJoins}
    WHERE balls.match_id = $1 AND balls.seq > $2 AND balls.seq <= $3
    ORDER BY balls.seq LIMIT 128`, [matchId, since, through])
  return rows.map(toBall)
}

export async function advanceMatch(matchId, { minimumDelay = 0, outcome = simulateDelivery } = {}) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Serialize the timer and admin requests on the match row.
    const { rows: [row] } = await client.query('SELECT * FROM matches WHERE id = $1 FOR UPDATE', [matchId])
    if (!row) {
      await client.query('COMMIT')
      return null
    }
    if (minimumDelay > 0 && row.last_delivery_at) {
      const { rows: [timing] } = await client.query(
        "SELECT clock_timestamp() >= $1::timestamptz + $2 * interval '1 millisecond' AS due",
        [row.last_delivery_at, minimumDelay]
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
    const ball = await saveDelivery(client, row.id, seq, active.cycle, delivery)
    await settleOverPredictions(client, row.id, active.cycle, delivery)
    await client.query(`UPDATE matches SET last_seq = $2, scoring_state = $3,
      last_delivery_at = clock_timestamp() WHERE id = $1`, [
      row.id, seq, { cycle: active.cycle, match: delivery.match }
    ])
    await client.query('COMMIT')
    return ball
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function getActiveMatch(client, row) {
  if (row.scoring_state && !row.scoring_state.match.result) return row.scoring_state
  const { rows } = await client.query(`SELECT id, team_id FROM players
    WHERE team_id IN ($1, $2) ORDER BY id`, [row.team_a, row.team_b])
  const priorCycles = await client.query(
    'SELECT COALESCE(max(cycle), 0) AS latest FROM match_cycles WHERE match_id = $1', [row.id])
  const cycle = priorCycles.rows[0].latest + 1
  const roster = id => ({ id, playerIds: rows.filter(player => player.team_id === id).map(player => player.id) })
  const match = createMatch({ battingFirst: roster(row.team_a), bowlingFirst: roster(row.team_b), overs: row.overs })
  await client.query('INSERT INTO match_cycles (match_id, cycle) VALUES ($1, $2)', [row.id, cycle])
  return { cycle, match }
}

async function saveDelivery(client, matchId, seq, cycle, { match, ball, result }) {
  // Save the next innings too when the first innings finishes on this ball.
  for (const innings of match.innings.slice(ball.innings - 1)) {
    await client.query(`INSERT INTO innings
      (match_id, cycle, innings, batting_team, runs, wickets, legal_balls, ended_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $8 THEN clock_timestamp() ELSE NULL END)
      ON CONFLICT (match_id, cycle, innings) DO UPDATE SET
      runs = EXCLUDED.runs, wickets = EXCLUDED.wickets, legal_balls = EXCLUDED.legal_balls,
      ended_at = EXCLUDED.ended_at`, [
      matchId, cycle, innings.number, innings.battingTeamId, innings.runs,
      innings.wickets, innings.legalBalls, Boolean(innings.endReason)
    ])
  }

  const { rows: [saved] } = await client.query(`WITH saved AS (
    INSERT INTO balls (match_id, seq, cycle, innings, over_number, ball_number, batter_id, bowler_id,
      bat_runs, extras, extra_type, boundary, dismissal, is_wicket, score_after, commentary)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *
  )
  SELECT saved.*, batter.name AS batter_name, bowler.name AS bowler_name
  FROM saved JOIN players batter ON batter.id = saved.batter_id
    JOIN players bowler ON bowler.id = saved.bowler_id`, [
    matchId, seq, cycle, ball.innings, ball.over, ball.ball, ball.batterId, ball.bowlerId,
    ball.batRuns, ball.extras, ball.extraType, ball.boundary, ball.dismissal, ball.isWicket,
    { ...ball.scoreAfter, matchResult: result }, describeDelivery({ ...ball, runs: ball.batRuns })
  ])
  if (result) {
    await client.query('UPDATE match_cycles SET ended_at = clock_timestamp() WHERE match_id = $1 AND cycle = $2', [matchId, cycle])
  }
  return toBall(saved)
}
