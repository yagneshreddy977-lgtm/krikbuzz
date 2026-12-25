import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import WebSocket from 'ws'
import { pool } from '../db/databasePool.js'
import { advanceMatch, readBalls } from '../db/matchRepository.js'
import { attachMatchWebSocket } from '../websocket/matchWebSocket.js'

if (process.env.NODE_ENV === 'production') throw Error('Use a development database')
process.env.JWT_SECRET = randomBytes(48).toString('hex')
const { app } = await import('../app.js')
const { signToken } = await import('../utils/jwtUtils.js')
const server = app.listen(0, '127.0.0.1')
const closeSockets = attachMatchWebSocket(server)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/api/matches'
const id = 'score-test-' + randomUUID()
const admin = randomUUID()
const viewers = []

async function waitForViewers(check) {
  const deadline = Date.now() + 5000
  while (!viewers.every(check)) {
    for (const viewer of viewers) if (viewer.error) throw viewer.error
    if (Date.now() >= deadline) assert.fail('Timed out waiting for the 50 viewers')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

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
  const scorecardResponse = await fetch(url + '/' + id + '/scorecard')
  assert.equal(scorecardResponse.status, 200)
  const scorecard = await scorecardResponse.json()
  assert.equal(scorecard.lastSeq, 14)
  assert.equal(scorecard.innings.length, 2)
  const [firstCard, secondCard] = scorecard.innings
  assert.deepEqual(firstCard.extras, { wide: 1, no_ball: 1, bye: 0, leg_bye: 0 })
  assert.equal(firstCard.batting[0].ballsFaced, 7)
  assert.equal(firstCard.batting[2].didBat, false)
  assert.deepEqual(firstCard.bowling.map(({ legalBalls, runs }) => ({ legalBalls, runs })), [{ legalBalls: 6, runs: 2 }])
  assert.equal(secondCard.batting[0].runs, 2)
  const oversResponse = await fetch(url + '/' + id + '/overs')
  assert.equal(oversResponse.status, 200)
  assert.deepEqual(await oversResponse.json(), { cycle: 1, lastSeq: 14, overs: [
    { innings: 1, over: 1, runs: 2, wickets: 0, legalBalls: 6 },
    { innings: 2, over: 1, runs: 2, wickets: 0, legalBalls: 6 }
  ] })
  assert.equal((await fetch(url + '/missing-match/scorecard')).status, 404)

  const matches = await fetch(url).then(response => response.json())
  assert.ok(matches.matches.some(match => match.id === 'demo'))
  assert.equal(matches.matches.find(match => match.id === id).result.by, 'tie')
  const historyResponse = await fetch(url + '/' + id + '/history')
  assert.equal(historyResponse.status, 200)
  const { history } = await historyResponse.json()
  assert.equal(history.length, 1)
  assert.equal(history[0].cycle, 1)
  assert.equal(history[0].result.by, 'tie')
  assert.deepEqual(history[0].innings.map(innings => [innings.teamId, innings.runs, innings.legalBalls]),
    [['india', 2, 6], ['australia', 2, 6]])
  const archived = await fetch(url + '/' + id + '/history/1/balls').then(response => response.json())
  assert.equal(archived.balls.length, 12)
  assert.equal(archived.nextBefore, 3)
  assert.ok(archived.balls.some(ball => ball.commentary === 'Wide'))
  assert.ok(archived.balls.some(ball => ball.commentary === 'No-ball'))
  const older = await fetch(url + '/' + id + '/history/1/balls?before=3').then(response => response.json())
  assert.deepEqual(older.balls.map(ball => ball.seq), [2, 1])
  assert.equal(older.nextBefore, null)
  assert.equal((await fetch(url + '/' + id + '/history/1/balls?before=-1')).status, 400)

  for (let index = 0; index < 50; index++) {
    const viewer = { ready: false, deliveries: [] }
    const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=${id}&since=14`)
    socket.on('error', error => { viewer.error = error })
    socket.on('message', data => {
      const event = JSON.parse(data)
      if (event.type === 'ready') viewer.ready = true
      if (event.type === 'ball') {
        viewer.deliveries.push({ seq: event.seq, delay: Date.now() - Date.parse(event.createdAt) })
      }
    })
    viewers.push(viewer)
  }
  await waitForViewers(viewer => viewer.ready)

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
  const activeBowlerDot = match => ({ bowlerId: match.innings.at(-1).overBowlerId })
  await advanceMatch(id, { outcome: activeBowlerDot })
  await advanceMatch(id, { outcome: activeBowlerDot })
  await waitForViewers(viewer => viewer.deliveries.length >= 3)
  for (const viewer of viewers) assert.deepEqual(viewer.deliveries.map(delivery => delivery.seq), [15, 16, 17])
  const slowest = Math.max(...viewers.flatMap(viewer => viewer.deliveries.map(delivery => delivery.delay)))
  assert.ok(slowest < 1000, `Slowest delivery took ${slowest} ms`)
  console.log(`50 WebSocket viewers received 3 saved balls each. Slowest receipt was ${slowest} ms.`)
  console.log('Demo storage, illegal balls, concurrent writes, cursor replay, admin delivery and cycle rollover passed')
} finally {
  closeSockets()
  server.close()
  await pool.query('DELETE FROM balls WHERE match_id = $1', [id])
  await pool.query('DELETE FROM innings WHERE match_id = $1', [id])
  await pool.query('DELETE FROM match_cycles WHERE match_id = $1', [id])
  await pool.query('DELETE FROM matches WHERE id = $1', [id])
  await pool.query('DELETE FROM users WHERE id = $1', [admin])
  await pool.end()
}
