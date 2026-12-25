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
  await Promise.all(Array.from({ length: 11 }, () => advanceMatch(id, { outcome: dot })))
  const finished = await readBalls(id, 0)
  assert.deepEqual(finished.map(ball => ball.seq), Array.from({ length: 12 }, (_, index) => index + 1))
  assert.equal(finished[5].innings, 1)
  assert.equal(finished[6].innings, 2)
  assert.equal(finished[11].scoreAfter.overs, '1.0')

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
  assert.equal(ball.seq, 13)
  const replay = await fetch(url + '/' + id + '/balls?since=10').then(response => response.json())
  assert.deepEqual(replay.balls.map(ball => ball.seq), [11, 12, 13])
  assert.deepEqual(replay.balls.at(-1), ball)
  assert.equal((await fetch(url + '/' + id + '/balls?since=-1')).status, 400)
  assert.equal((await fetch(url + '/missing-match/balls')).status, 404)
  console.log('Demo storage, concurrent writes, cursor replay, admin delivery and cycle rollover passed')
} finally {
  server.close()
  await pool.query('DELETE FROM balls WHERE match_id = $1', [id])
  await pool.query('DELETE FROM innings WHERE match_id = $1', [id])
  await pool.query('DELETE FROM match_cycles WHERE match_id = $1', [id])
  await pool.query('DELETE FROM matches WHERE id = $1', [id])
  await pool.query('DELETE FROM users WHERE id = $1', [admin])
  await pool.end()
}
