import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { pool } from '../db/databasePool.js'
import { advanceMatch } from '../db/matchRepository.js'

if (process.env.NODE_ENV === 'production') throw Error('Use a development database')
process.env.JWT_SECRET = randomBytes(48).toString('hex')
const { app } = await import('../app.js')
const { signToken } = await import('../utils/jwtUtils.js')
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const id = 'fan-test-' + randomUUID()
const users = Array.from({ length: 3 }, () => randomUUID())
const base = 'http://127.0.0.1:' + server.address().port + '/api/matches/' + id

function request(path, { user, body } = {}) {
  const headers = {}
  if (user) headers.Authorization = 'Bearer ' + signToken(user)
  if (body) headers['Content-Type'] = 'application/json'
  return fetch(base + '/' + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) })
}

try {
  await pool.query("INSERT INTO matches (id, team_a, team_b, overs) VALUES ($1, 'india', 'australia', 2)", [id])
  for (const [index, user] of users.entries()) {
    await pool.query("INSERT INTO users (id, email, name, password_hash, role) VALUES ($1,$2,$3,'unused','fan')",
      [user, user + '@example.invalid', 'Fan ' + index])
  }
  const bowl = (slot, outcome = {}) => advanceMatch(id, {
    outcome: match => ({ bowlerId: match.teams[1].playerIds[slot], ...outcome })
  })
  await bowl(0)
  const { window } = await request('predictions').then(response => response.json())
  assert.deepEqual(window, { cycle: 1, innings: 1, over: 2 })
  const pick = (user, bucket) => request('predictions', { user, body: { ...window, bucket } })
  assert.equal((await pick(undefined, '6-10')).status, 401)
  assert.equal((await pick(users[0], 'invalid')).status, 400)
  const submitted = await Promise.all([pick(users[0], '6-10'), pick(users[0], '6-10'), pick(users[1], '11+')])
  assert.deepEqual(submitted.map(response => response.status).sort(), [201, 201, 409])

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
  console.log('Prediction sign-in, duplicate submissions, wide-ball lock, extras and leaderboard passed')
  assert.equal((await request('chat', { body: { message: 'Guests cannot post' } })).status, 401)
  assert.equal((await request('chat', { user: users[0], body: { message: '  ' } })).status, 400)
  const messages = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    request('chat', { user: users[0], body: { message: '  Message ' + index + '  ' } })))
  assert.deepEqual(messages.map(response => response.status).sort(), [201, 201, 201, 201, 201, 429])
  assert.ok(Number(messages.find(response => response.status === 429).headers.get('Retry-After')) > 0)
  const chat = await request('chat').then(response => response.json())
  assert.equal(chat.messages.length, 5)
  for (const item of chat.messages) {
    assert.equal(item.name, 'Fan 0')
    assert.match(item.body, /^Message \d$/)
    assert.equal(typeof item.messageId, 'string')
  }
  console.log('Chat sign-in, validation, concurrent rate limiting and history passed')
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
  const restore = { ...remove, action: 'restore', reason: 'Review complete' }
  assert.equal((await request('chat/moderation', { user: users[2], body: restore })).status, 200)
  const restoredChat = await request('chat').then(response => response.json())
  assert.equal(restoredChat.messages.some(item => item.messageId === messageId), true)
  const log = await request('chat/moderation', { user: users[2] }).then(response => response.json())
  assert.deepEqual(log.actions.map(({ action, reason, moderator }) => [action, reason, moderator]), [
    ['restore', 'Review complete', 'Fan 2'], ['remove', 'Integration test', 'Fan 2']
  ])
  console.log('Admin-only moderation, public removal, restoration and audit history passed')
} finally {
  server.close()
  await pool.query('DELETE FROM chat_moderation_actions WHERE match_id = $1', [id])
  await pool.query('DELETE FROM chat_messages WHERE match_id = $1', [id])
  await pool.query('DELETE FROM predictions WHERE match_id = $1', [id])
  await pool.query('DELETE FROM balls WHERE match_id = $1', [id])
  await pool.query('DELETE FROM innings WHERE match_id = $1', [id])
  await pool.query('DELETE FROM match_cycles WHERE match_id = $1', [id])
  await pool.query('DELETE FROM matches WHERE id = $1', [id])
  await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [users])
  await pool.end()
}
