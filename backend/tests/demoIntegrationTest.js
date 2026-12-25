import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { pool } from '../db/databasePool.js'
import { advanceMatch, readBalls } from '../db/matchRepository.js'

if (process.env.NODE_ENV === 'production') throw Error('Use a development database')
process.env.JWT_SECRET = randomBytes(48).toString('hex')
const { app } = await import('../app.js')
const { signToken } = await import('../utils/jwtUtils.js')
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/api/matches'
const id = 'score-test-' + randomUUID()
const admin = randomUUID()

try {
  await pool.query("INSERT INTO matches (id, team_a, team_b, overs) VALUES ($1, 'india', 'australia', 1)", [id])
  await pool.query("INSERT INTO users (id, email, name, password_hash, role) VALUES ($1,$2,'Temporary admin','unused','admin')",
    [admin, admin + '@example.invalid'])
  const dot = match => ({ bowlerId: match.teams[match.innings.at(-1).number === 1 ? 1 : 0].playerIds[0] })
  const simultaneous = await Promise.all([
    advanceMatch(id, { minimumDelay: 2000, outcome: dot }),
    advanceMatch(id, { minimumDelay: 2000, outcome: dot })
  ])
  assert.equal(simultaneous.filter(Boolean).length, 1)
  assert.equal(simultaneous.find(Boolean).seq, 1)
  await Promise.all(Array.from({ length: 4 }, () => advanceMatch(id, { outcome: dot })))
  for (const extraType of ['wide', 'no_ball']) {
    await advanceMatch(id, { outcome: match => ({ ...dot(match), extraType, extras: 1 }) })
  }
  await advanceMatch(id, { outcome: dot })
  await advanceMatch(id, { outcome: match => ({ ...dot(match), batRuns: 2 }) })
  await Promise.all(Array.from({ length: 5 }, () => advanceMatch(id, { outcome: dot })))
  const finished = await readBalls(id, 0)
  assert.deepEqual(finished.map(ball => ball.seq), Array.from({ length: 14 }, (_, index) => index + 1))
  assert.equal(finished[7].innings, 1)
  assert.equal(finished[8].innings, 2)
  assert.equal(finished[13].scoreAfter.overs, '1.0')

  const finalOverBalls = await fetch(url + '/' + id + '/balls?since=5').then(response => response.json())
  assert.deepEqual(finalOverBalls.balls.slice(0, 3).map(ball => ({
    extra: ball.extraType, legal: ball.isLegal, ball: ball.ball,
    overs: ball.scoreAfter.overs, runs: ball.scoreAfter.runs
  })), [
    { extra: 'wide', legal: false, ball: 6, overs: '0.5', runs: 1 },
    { extra: 'no_ball', legal: false, ball: 6, overs: '0.5', runs: 2 },
    { extra: null, legal: true, ball: 6, overs: '1.0', runs: 2 }
  ])
  const savedInnings = await pool.query('SELECT runs, legal_balls FROM innings WHERE match_id=$1 AND innings=1', [id])
  assert.deepEqual(savedInnings.rows, [{ runs: 2, legal_balls: 6 }])

  const matches = await fetch(url).then(response => response.json())
  assert.ok(matches.matches.some(match => match.id === 'demo'))
  assert.equal(matches.matches.find(match => match.id === id).result.by, 'tie')

  const adminResponse = await fetch(url + '/' + id + '/simulate', {
    method: 'POST', headers: { Authorization: 'Bearer ' + signToken(admin) }
  })
  assert.equal(adminResponse.status, 200)
  const { ball } = await adminResponse.json()
  assert.equal(ball.cycle, 2)
  assert.equal(ball.innings, 1)
  assert.equal(ball.seq, 15)
  const replay = await fetch(url + '/' + id + '/balls?since=12').then(response => response.json())
  assert.deepEqual(replay.balls.map(ball => ball.seq), [13, 14, 15])
  assert.deepEqual(replay.balls.at(-1), ball)
  assert.equal((await fetch(url + '/' + id + '/balls?since=-1')).status, 400)
  assert.equal((await fetch(url + '/missing-match/balls')).status, 404)
  console.log('Demo storage, illegal balls, concurrent writes, cursor replay, admin delivery and cycle rollover passed')
} finally {
  server.close()
  await pool.query('DELETE FROM balls WHERE match_id = $1', [id])
  await pool.query('DELETE FROM innings WHERE match_id = $1', [id])
  await pool.query('DELETE FROM match_cycles WHERE match_id = $1', [id])
  await pool.query('DELETE FROM matches WHERE id = $1', [id])
  await pool.query('DELETE FROM users WHERE id = $1', [admin])
  await pool.end()
}
