import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import WebSocket from 'ws'
import { pool } from '../db/databasePool.js'
import { advanceMatch } from '../db/matchRepository.js'
import { startCommentaryWorker } from '../services/ai/commentaryWorker.js'
import { modelAvailable } from '../services/ai/modelClient.js'
import { attachMatchWebSocket } from '../websocket/matchWebSocket.js'

if (process.env.NODE_ENV === 'production') throw Error('Use a development database')
process.env.JWT_SECRET = randomBytes(48).toString('hex')
delete process.env.AI_MODEL
delete process.env.AI_FALLBACK_MODEL
const { app } = await import('../app.js')
const { signToken } = await import('../utils/jwtUtils.js')
const server = app.listen(0, '127.0.0.1')
const closeSockets = attachMatchWebSocket(server)
await once(server, 'listening')
const id = 'fan-test-' + randomUUID()
const openingExtras = ['wide', 'no_ball']
const openingMatches = openingExtras.map(extra => id + '-' + extra.replace('_', '-'))
const matchIds = [id, ...openingMatches]
const mockModel = 'mock-cricket-' + id
const users = Array.from({ length: 3 }, () => randomUUID())
const openingFans = Array.from({ length: 3 }, () => randomUUID())
const burstFans = Array.from({ length: 20 }, () => randomUUID())
const base = 'http://127.0.0.1:' + server.address().port + '/api/matches/'
const commentaryBatches = []
let modelQuestions = 0
const model = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const { messages } = JSON.parse(body)
  const input = JSON.parse(messages[1].content)
  res.setHeader('Content-Type', 'application/json')
  if (input.message === 'End of the quota fixture') {
    res.statusCode = 429
    res.end(JSON.stringify([{ error: { details: [{
      '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '10800s'
    }] } }]))
    return
  }
  if (input.candidates) commentaryBatches.push(input.candidates.length)
  if (input.question) modelQuestions++
  const content = input.candidates ? JSON.stringify(input.candidates.map(() => 2)) :
    input.question ? (input.question.includes('weather') ? 'unsupported' : 'top_scorer') :
    input.message === 'This fixture needs a 503' ? 'invalid' :
    input.message === 'Main tumhe maar daalunga' ? 'BLOCK' : 'ALLOW'
  res.end(JSON.stringify({ choices: [{ message: { content } }] }))
})
let stopCommentary

function request(path, { user, body, matchId = id } = {}) {
  const headers = {}
  if (user) headers.Authorization = 'Bearer ' + signToken(user)
  if (body) headers['Content-Type'] = 'application/json'
  return fetch(base + matchId + '/' + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) })
}

function requestAwards(user) {
  return fetch(new URL('/api/auth/me/prediction-awards', base), {
    headers: user ? { Authorization: 'Bearer ' + signToken(user) } : {}
  })
}

function watchChat(matchId) {
  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=${matchId}&since=0`)
  const viewer = { socket, snapshots: [] }
  socket.on('error', error => { viewer.error = error })
  socket.on('message', data => {
    const event = JSON.parse(data)
    if (event.type !== 'chat') return
    if (event.matchId !== matchId) {
      viewer.error = Error('A chat update crossed match rooms')
      return
    }
    viewer.snapshots.push({ messages: event.messages, time: Date.now() })
  })
  return viewer
}

async function waitForChat(viewers, condition) {
  const deadline = Date.now() + 5000
  while (!viewers.every(viewer => {
    const snapshot = viewer.snapshots.at(-1)
    return snapshot && condition(snapshot.messages)
  })) {
    for (const viewer of viewers) if (viewer.error) throw viewer.error
    if (Date.now() >= deadline) assert.fail('Timed out waiting for chat on the WebSocket')
    await wait(15)
  }
}

async function checkOpeningOver(matchId, extraType) {
  await pool.query(`INSERT INTO matches (id, team_a, team_b, overs, scheduled_at)
    VALUES ($1, 'india', 'australia', 1, clock_timestamp() + interval '1 day')`, [matchId])
  const getWindow = async () => (await request('predictions', { matchId }).then(response => response.json())).window
  const opening = { cycle: 1, innings: 1, over: 1 }
  assert.deepEqual(await getWindow(), opening)
  const untouched = await pool.query('SELECT cycle FROM match_cycles WHERE match_id=$1', [matchId])
  assert.equal(untouched.rowCount, 0)

  const pick = (user, bucket, window = opening) =>
    request('predictions', { matchId, user, body: { ...window, bucket } })
  const slips = await Promise.all([pick(openingFans[0], '0-5'), pick(openingFans[0], '0-5'), pick(openingFans[1], '6-10')])
  assert.deepEqual(slips.map(response => response.status).sort(), [201, 201, 409])
  assert.equal((await pick(openingFans[2], '11+')).status, 201)
  const pending = await pool.query('SELECT cycle, started_at FROM match_cycles WHERE match_id=$1', [matchId])
  assert.deepEqual(pending.rows, [{ cycle: 1, started_at: null }])

  const bowl = (outcome = {}) => advanceMatch(matchId, {
    outcome: match => ({
      bowlerId: match.teams[match.innings.at(-1).number === 1 ? 1 : 0].playerIds[0],
      ...outcome
    })
  })
  const first = await bowl({ extraType, extras: 1 })
  assert.deepEqual([first.seq, first.cycle, first.over, first.isLegal, first.scoreAfter.legalBalls], [1, 1, 1, false, 0])
  assert.equal((await pick(openingFans[2], '0-5')).status, 409)
  assert.deepEqual(await getWindow(), { cycle: 1, innings: 2, over: 1 })
  const started = await pool.query('SELECT started_at FROM match_cycles WHERE match_id=$1 AND cycle=1', [matchId])
  assert.ok(started.rows[0].started_at instanceof Date)

  for (let ball = 0; ball < 6; ball++) await bowl()
  const { leaderboard } = await request('leaderboard', { matchId }).then(response => response.json())
  assert.deepEqual(leaderboard.map(({ points }) => points), [10, 3, 0])
  await bowl({ batRuns: 2 })
  const next = { cycle: 2, innings: 1, over: 1 }
  assert.deepEqual(await getWindow(), next)
  assert.equal((await pick(openingFans[2], '0-5')).status, 409)
  const nextPick = await pick(openingFans[2], '0-5', { innings: next.innings, over: next.over })
  assert.equal(nextPick.status, 201)
  assert.equal((await nextPick.json()).prediction.cycle, 2)
  const nextBall = await bowl({ extraType, extras: 1 })
  assert.deepEqual([nextBall.seq, nextBall.cycle], [9, 2])
  assert.equal((await pick(openingFans[0], '0-5', next)).status, 409)
}

try {
  await pool.query("INSERT INTO matches (id, team_a, team_b, overs) VALUES ($1, 'india', 'australia', 2)", [id])
  for (const [index, user] of [...users, ...openingFans].entries()) {
    await pool.query("INSERT INTO users (id, email, name, password_hash, role) VALUES ($1,$2,$3,'unused','fan')",
      [user, user + '@example.invalid', 'Fan ' + index])
  }
  for (const [index, extraType] of openingExtras.entries()) {
    await checkOpeningOver(openingMatches[index], extraType)
  }
  assert.equal((await requestAwards()).status, 401)
  assert.deepEqual(await requestAwards(openingFans[2]).then(response => response.json()), { awards: [] })
  const crossMatchAwards = await requestAwards(openingFans[0]).then(response => response.json())
  assert.deepEqual(crossMatchAwards.awards.map(award => award.matchId), openingMatches)
  console.log('Opening predictions save before kickoff, lock on a wide or no-ball, score, and reopen for the next cycle')
  const bowl = (slot, outcome = {}) => advanceMatch(id, {
    outcome: match => ({ bowlerId: match.teams[1].playerIds[slot], ...outcome })
  })
  await bowl(0)
  const { window } = await request('predictions').then(response => response.json())
  assert.deepEqual(window, { cycle: 1, innings: 1, over: 2 })
  const pick = (user, bucket, cycle) => request('predictions', {
    user, body: { innings: window.innings, over: window.over, bucket, cycle }
  })
  assert.equal((await pick(undefined, '6-10')).status, 401)
  assert.equal((await pick(users[0], 'invalid')).status, 400)
  assert.equal((await pick(users[2], '0-5', window.cycle + 1)).status, 409)
  const submitted = await Promise.all([pick(users[0], '6-10'), pick(users[0], '6-10', window.cycle), pick(users[1], '11+')])
  assert.deepEqual(submitted.map(response => response.status).sort(), [201, 201, 409])
  const { prediction: accepted } = await submitted[2].json()
  assert.deepEqual(accepted, { ...window, bucket: '11+' })
  assert.deepEqual(await requestAwards(users[0]).then(response => response.json()), { awards: [] })

  for (let ball = 1; ball < 6; ball++) await bowl(0)
  await bowl(1, { extraType: 'wide', extras: 1 })
  assert.equal((await pick(users[2], '0-5')).status, 409)
  await bowl(1, { batRuns: 6, boundary: 6 })
  for (let ball = 1; ball < 6; ball++) await bowl(1)
  const { leaderboard } = await request('leaderboard').then(response => response.json())
  assert.deepEqual(leaderboard.map(({ name, points, correct }) => [name, points, correct]), [
    ['Fan 0', 10, 1], ['Fan 1', 3, 0]
  ])
  await pool.query("UPDATE predictions SET created_at = now() - interval '45 days' WHERE match_id=$1 AND user_id=$2", [id, users[1]])
  const { leaderboard: recentLeaderboard } = await request('leaderboard?period=recent').then(response => response.json())
  assert.deepEqual(recentLeaderboard.map(({ name }) => name), ['Fan 0'])
  const activityResponse = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/me/activity', {
    headers: { Authorization: 'Bearer ' + signToken(users[0]) }
  })
  assert.equal(activityResponse.status, 200)
  const profile = await activityResponse.json()
  assert.deepEqual(profile.activity, { picks: 1, correct: 1, points: 10 })
  assert.equal(profile.recent[0].matchId, id)
  const { predictions } = await request('predictions/mine', { user: users[0] }).then(response => response.json())
  assert.deepEqual(predictions, [{ ...window, bucket: '6-10', points: 10, settledRuns: 7, voided: false }])
  for (const [user, points] of [[users[0], 10], [users[1], 3]]) {
    const { awards } = await requestAwards(user).then(response => response.json())
    assert.equal(awards.length, 1)
    const [{ settledAt, ...award }] = awards
    assert.ok(Date.parse(settledAt))
    assert.deepEqual(award, { matchId: id, teamA: 'India', teamB: 'Australia', ...window, points })
  }
  console.log('Prediction notifications cover both matches, stay private and report only settled points')
  console.log('Prediction sign-in, duplicate submissions, wide-ball lock, extras and leaderboard passed')

  await pool.query(`INSERT INTO users (id,email,name,password_hash,role)
    SELECT id, id::text || '@example.invalid', 'Load fan', 'unused', 'fan'
    FROM unnest($1::uuid[]) AS fan(id)`, [burstFans])
  const chasePick = { innings: 2, over: 1, bucket: '0-5' }
  const burstPicks = await Promise.all(burstFans.flatMap(user => [1, 2].map(() => request('predictions', { user, body: chasePick }))))
  assert.equal(burstPicks.filter(response => response.status === 201).length, burstFans.length)
  assert.equal(burstPicks.filter(response => response.status === 409).length, burstFans.length)
  console.log('40 concurrent prediction requests saved one pick per fan and rejected every duplicate')

  const ask = question => request('ask', { body: { question } }).then(response => response.json())
  const offlineAnswer = await ask('Who is the top scorer?')
  assert.match(offlineAnswer.answer, /with 6 runs\./)
  assert.equal(offlineAnswer.mode, 'rules')
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  process.env.AI_MODEL = mockModel
  process.env.AI_API_KEY = 'test-key'
  process.env.AI_BASE_URL = 'http://127.0.0.1:' + model.address().port + '/v1'
  assert.deepEqual(await ask('Who is the top scorer?'), offlineAnswer)
  assert.equal(modelQuestions, 0)
  const aiAnswer = await ask('Who has put the most runs on the board?')
  assert.deepEqual(aiAnswer, { ...offlineAnswer, mode: 'ai' })
  assert.match((await ask('What is the weather?')).answer, /I can’t answer that from the saved match data/)
  assert.equal((await request('ask', { body: { question: '' } })).status, 400)

  await advanceMatch(id, {
    outcome: match => ({ bowlerId: match.teams[0].playerIds[0], batRuns: 4, boundary: 4 })
  })
  await advanceMatch(id, {
    outcome: match => ({ bowlerId: match.teams[0].playerIds[0] })
  })
  const commentaryPath = 'commentary?since=' + aiAnswer.sequence
  const readCommentary = async () => (await request(commentaryPath).then(response => response.json())).updates
  async function waitForCommentary(count) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const updates = await readCommentary()
      if (updates.length === count && updates.every(item => item.commentarySource === 'ai')) return updates
      await wait(100)
    }
    assert.fail('The saved deliveries did not receive commentary')
  }
  const pending = await readCommentary()
  assert.deepEqual(pending.map(item => item.commentarySource), ['pending', 'pending'])
  assert.match(pending[1].commentary, /four/i)
  stopCommentary = startCommentaryWorker({ matchId: id })
  const updated = await waitForCommentary(2)
  assert.deepEqual(updated.map(item => item.seq), pending.map(item => item.seq))
  assert.deepEqual(updated.map(item => item.commentarySource), ['ai', 'ai'])
  assert.deepEqual(commentaryBatches, [9])
  assert.match(updated[1].commentary, /^Four\. .+ faced .+\.$/)
  console.log('Quota-free common questions, model-assisted Ask and commentary passed')

  const chatViewers = Array.from({ length: 50 }, () => watchChat(id))
  const otherMatch = watchChat(openingMatches[0])
  await waitForChat([...chatViewers, otherMatch], messages => messages.length === 0)

  const abuse = 'Main tumhe maar daalunga'
  assert.equal((await request('chat', { user: users[1], body: { text: abuse } })).status, 422)
  assert.equal((await request('chat', { user: users[1], body: { text: 'This fixture needs a 503' } })).status, 503)
  assert.equal((await request('chat', { body: { message: 'Guests cannot post' } })).status, 401)
  assert.equal((await request('chat', { user: users[0], body: { message: '  ' } })).status, 400)
  const messages = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    request('chat', { user: users[0], body: { text: '  Message ' + index + '  ' } })))
  assert.deepEqual(messages.map(response => response.status).sort(), [201, 201, 201, 201, 201, 429])
  assert.ok(Number(messages.find(response => response.status === 429).headers.get('Retry-After')) > 0)
  const chat = await request('chat').then(response => response.json())
  assert.equal(chat.messages.length, 5)
  for (const item of chat.messages) {
    assert.equal(item.name, 'Fan 0')
    assert.match(item.body, /^Message \d$/)
    assert.equal(typeof item.messageId, 'string')
  }
  const rejected = 'Message ' + messages.findIndex(response => response.status === 429)
  await waitForChat(chatViewers, snapshot =>
    snapshot.map(item => item.messageId).join(',') === chat.messages.map(item => item.messageId).join(','))
  const slowestChat = Math.max(...chatViewers.flatMap(viewer => chat.messages.map(message => {
    const received = viewer.snapshots.find(snapshot => snapshot.messages.some(item => item.messageId === message.messageId))
    return received.time - Date.parse(message.createdAt)
  })))
  assert.ok(slowestChat < 1000, `Slowest chat delivery took ${slowestChat} ms`)
  assert.ok(chatViewers.every(viewer => viewer.snapshots.every(snapshot =>
    snapshot.messages.every(item => item.body !== abuse && item.body !== rejected))))
  assert.equal(otherMatch.error, undefined)
  assert.ok(otherMatch.snapshots.every(snapshot => snapshot.messages.length === 0))
  console.log(`50 same-match viewers received all 5 accepted chat messages within ${slowestChat} ms. No messages crossed rooms.`)
  console.log('AI moderation, chat sign-in, validation, concurrent rate limiting and history passed')
  const messageId = chat.messages[0].messageId
  const remove = { messageId, action: 'remove', reason: 'Integration test' }
  assert.equal((await request('chat/moderation', { user: users[1] })).status, 403)
  assert.equal((await request('chat/moderation', { user: users[1], body: remove })).status, 403)
  await pool.query("UPDATE users SET role='admin' WHERE id=$1", [users[2]])
  const removeResults = await Promise.all([remove, remove].map(body =>
    request('chat/moderation', { user: users[2], body })))
  assert.deepEqual(removeResults.map(response => response.status).sort(), [200, 409])
  const publicChat = await request('chat').then(response => response.json())
  assert.equal(publicChat.messages.some(item => item.messageId === messageId), false)
  await waitForChat(chatViewers, snapshot => snapshot.length === 4 && !snapshot.some(item => item.messageId === messageId))
  const restore = { ...remove, action: 'restore', reason: 'Review complete' }
  assert.equal((await request('chat/moderation', { user: users[2], body: restore })).status, 200)
  const restoredChat = await request('chat').then(response => response.json())
  assert.equal(restoredChat.messages.some(item => item.messageId === messageId), true)
  await waitForChat(chatViewers, snapshot => snapshot.some(item => item.messageId === messageId))
  const log = await request('chat/moderation', { user: users[2] }).then(response => response.json())
  assert.deepEqual(log.actions.map(({ action, reason, moderator }) => [action, reason, moderator]), [
    ['restore', 'Review complete', 'Fan 2'], ['remove', 'Integration test', 'Fan 2']
  ])
  console.log('Admin-only moderation, public removal, restoration and audit history passed')
  const disconnected = chatViewers.pop()
  disconnected.socket.terminate()
  const burstChat = await Promise.all(burstFans.map((user, index) =>
    request('chat', { user, body: { text: 'Great drive, fan ' + index } })))
  assert.ok(burstChat.every(response => response.status === 201))
  const recentChat = await request('chat').then(response => response.json())
  assert.equal(recentChat.messages.filter(message => message.name === 'Load fan').length, burstFans.length)
  const reconnected = watchChat(id)
  await waitForChat([...chatViewers, reconnected], snapshot => snapshot.length === 25)
  console.log('20 concurrent chat sends arrived over WebSocket and reconnect restored the latest messages')
  await pool.query(`UPDATE chat_messages SET created_at=created_at - interval '11 seconds'
    WHERE match_id=$1 AND user_id=$2`, [id, users[0]])
  const afterWindow = await request('chat', { user: users[0], body: { text: 'The over is back on' } })
  assert.equal(afterWindow.status, 201)
  await waitForChat([...chatViewers, reconnected], snapshot => snapshot.length === 26)
  console.log('Chat accepted a new message after the 10-second limit expired')
  assert.equal((await request('chat', { user: users[1], body: { text: 'End of the quota fixture' } })).status, 503)
  const now = Date.now
  const baseline = now()
  try {
    Date.now = () => baseline + 301_000
    assert.equal(modelAvailable(), false)
    Date.now = () => baseline + 10_801_000
    assert.equal(modelAvailable(), true)
  } finally {
    Date.now = now
  }
  stopCommentary()
  await advanceMatch(id, {
    outcome: match => ({ bowlerId: match.teams[0].playerIds[0], extras: 2, extraType: 'wide' })
  })
  stopCommentary = startCommentaryWorker({ matchId: id })
  const duringCooldown = await waitForCommentary(3)
  assert.match(duringCooldown[0].commentary, /^Wide, 2 total runs\. .+ faced .+\.$/)
  assert.deepEqual(commentaryBatches, [9])
  console.log('Saved commentary choices work after a worker restart during a quota pause')
  console.log('Chat fails closed and respects the provider quota reset')
} finally {
  stopCommentary?.()
  model.close()
  closeSockets()
  server.close()
  await pool.query('DELETE FROM commentary_styles WHERE model=$1', [mockModel])
  await pool.query('DELETE FROM chat_moderation_actions WHERE match_id = $1', [id])
  await pool.query('DELETE FROM chat_messages WHERE match_id = $1', [id])
  await pool.query('DELETE FROM predictions WHERE match_id = ANY($1::text[])', [matchIds])
  await pool.query('DELETE FROM balls WHERE match_id = ANY($1::text[])', [matchIds])
  await pool.query('DELETE FROM innings WHERE match_id = ANY($1::text[])', [matchIds])
  await pool.query('DELETE FROM match_cycles WHERE match_id = ANY($1::text[])', [matchIds])
  await pool.query('DELETE FROM matches WHERE id = ANY($1::text[])', [matchIds])
  await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[...users, ...openingFans, ...burstFans]])
  await pool.end()
}
