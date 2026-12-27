import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import Redis from 'ioredis'
import WebSocket from 'ws'
import { pool } from '../db/databasePool.js'
import { advanceMatch } from '../db/matchRepository.js'

if (process.env.NODE_ENV === 'production') throw Error('Use a migrated development database')
if (!process.env.REDIS_URL) throw Error('Set REDIS_URL for the two-instance test')

process.env.JWT_SECRET = randomBytes(48).toString('hex')
process.env.AI_MODEL = ''
const { signToken } = await import('../utils/jwtUtils.js')
const id = 'redis-test-' + randomUUID()
const channel = 'krikbuzz:test:' + id
const admin = randomUUID()
const processes = []
const viewers = []
const announcements = []
const redis = new Redis(process.env.REDIS_URL, { lazyConnect: true, connectTimeout: 2000, commandTimeout: 2000 })
const observer = redis.duplicate()
redis.on('error', () => {})
observer.on('error', () => {})

function startReplica() {
  const child = spawn(process.execPath, ['backend/server.js'], {
    env: {
      ...process.env, PORT: '0', HOST: '127.0.0.1', REDIS_MATCH_CHANNEL: channel,
      DEMO_SIMULATOR_ENABLED: 'false'
    },
    stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true
  })
  const output = createInterface({ input: child.stdout })
  const exited = once(child, 'exit')
  processes.push({ child, exited, output })
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(Error('Replica did not start')), 8000)
    const earlyExit = () => finish(Error('Replica exited before it could listen'))
    function finish(error, port) {
      clearTimeout(timeout)
      output.off('line', readPort)
      child.off('exit', earlyExit)
      if (error) reject(error)
      else resolve(port)
    }
    function readPort(line) {
      const match = line.match(/listening on port (\d+)/)
      if (match) finish(null, Number(match[1]))
    }
    output.on('line', readPort)
    child.once('exit', earlyExit)
  })
}

function connect(port, since) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${id}&since=${since}`)
  const viewer = { port, socket, events: [], chat: [], error: null }
  socket.on('error', error => { viewer.error = error })
  socket.on('message', data => {
    const message = JSON.parse(data)
    if (message.type === 'ball' || message.type === 'ready') viewer.events.push({ ...message, received: Date.now() })
    if (message.type === 'chat') viewer.chat = message.messages
  })
  viewers.push(viewer)
  return viewer
}

async function waitFor(group, predicate, timeout = 5000) {
  const deadline = Date.now() + timeout
  while (!predicate()) {
    for (const viewer of group) {
      if (viewer.error) throw viewer.error
      assert.ok(viewer.socket.readyState < WebSocket.CLOSING, 'A viewer unexpectedly disconnected')
    }
    assert.ok(Date.now() < deadline, 'Timed out waiting for the two-instance delivery test')
    await delay(5)
  }
}

async function simulate(port) {
  const response = await fetch(`http://127.0.0.1:${port}/api/matches/${id}/simulate`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + signToken(admin) }, signal: AbortSignal.timeout(5000)
  })
  assert.equal(response.status, 200, 'Admin delivery on replica ' + port)
  return (await response.json()).ball
}

const sequence = events => events.filter(event => event.type === 'ball').map(event => event.seq)
const ready = viewer => viewer.events.some(event => event.type === 'ready')
const saw = (viewer, seq) => viewer.events.some(event => event.type === 'ball' && event.seq === seq)

try {
  await redis.connect()
  await pool.query("INSERT INTO matches (id, team_a, team_b, overs) VALUES ($1, 'india', 'australia', 5)", [id])
  await pool.query("INSERT INTO users (id, email, name, password_hash, role) VALUES ($1,$2,'Temporary admin','unused','admin')",
    [admin, admin + '@example.invalid'])
  const ports = await Promise.all([startReplica(), startReplica()])
  assert.notEqual(...ports)
  assert.equal(Number((await redis.pubsub('NUMSUB', channel))[1]), 2, 'Both replicas must subscribe to Redis')
  observer.on('message', (_channel, message) => {
    const event = JSON.parse(message)
    if (event.type === 'ball' && event.matchId === id) announcements.push(event.seq)
  })
  await observer.connect()
  await observer.subscribe(channel)

  const fans = Array.from({ length: 50 }, (_, index) => connect(ports[index % 2], 0))
  await waitFor(fans, () => fans.every(ready))
  const opening = await Promise.all(Array.from({ length: 6 }, (_, index) => simulate(ports[index % 2])))
  await waitFor(fans, () => fans.every(fan => saw(fan, 6)) && announcements.length >= 6)
  assert.deepEqual(announcements.slice().sort((a, b) => a - b), [1, 2, 3, 4, 5, 6])
  assert.deepEqual(opening.map(ball => ball.seq).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6])

  const receiptTimes = fans.flatMap(fan => {
    assert.deepEqual(sequence(fan.events), [1, 2, 3, 4, 5, 6])
    return fan.events.filter(event => event.type === 'ball').map(ball => ball.received - Date.parse(ball.createdAt))
  })
  const slowest = Math.max(...receiptTimes)
  assert.ok(slowest < 1000, `Slowest Redis delivery took ${slowest} ms`)
  console.log(`25 fans per replica received all 6 balls. Slowest of ${receiptTimes.length} receipts: ${slowest} ms.`)

  const switched = fans.slice(0, 10)
  await Promise.all(switched.map(async fan => {
    const closed = once(fan.socket, 'close')
    fan.socket.close()
    await closed
  }))
  const stillConnected = fans.slice(switched.length)

  // A writer without a Redis publisher simulates a missed notice after commit.
  const unannounced = await advanceMatch(id)
  assert.equal(unannounced.seq, 7)
  await waitFor(stillConnected, () => stillConnected.every(fan => saw(fan, 7)), 3000)
  assert.ok(!announcements.includes(7))
  const recovery = Math.max(...stillConnected.map(fan =>
    fan.events.find(event => event.type === 'ball' && event.seq === 7).received - new Date(unannounced.createdAt).getTime()))
  assert.ok(recovery < 1000, `Slowest database recovery took ${recovery} ms`)
  assert.equal((await simulate(ports[1])).seq, 8)
  assert.equal((await simulate(ports[0])).seq, 9)

  const resumed = switched.map(fan => connect(ports.find(port => port !== fan.port), 6))
  await waitFor(resumed, () => resumed.every(ready))
  assert.equal((await simulate(ports[1])).seq, 10)
  const active = [...stillConnected, ...resumed]
  await waitFor(active, () => active.every(fan => saw(fan, 10)) && announcements.length >= 9)
  assert.deepEqual(announcements.slice().sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 8, 9, 10])
  for (const fan of resumed) assert.deepEqual(fan.events.map(({ type, seq }) => [type, seq]), [
    ['ball', 7], ['ball', 8], ['ball', 9], ['ready', 9], ['ball', 10]
  ])
  for (const fan of stillConnected) assert.deepEqual(sequence(fan.events), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  const afterSwitch = [
    ...stillConnected.flatMap(fan => fan.events.filter(event => event.type === 'ball' && event.seq > 7)),
    ...resumed.map(fan => fan.events.at(-1))
  ]
  const resumedLiveMax = Math.max(...afterSwitch.map(ball => ball.received - Date.parse(ball.createdAt)))
  assert.ok(resumedLiveMax < 1000, `Slowest live delivery during the reconnect test took ${resumedLiveMax} ms`)
  console.log('10 fans switched replicas and replayed 3 missed balls each before receiving live play.')
  console.log(`Slowest live delivery during the reconnect test: ${resumedLiveMax} ms.`)
  console.log(`Both replicas recovered a missed Redis notice from PostgreSQL within ${recovery} ms.`)

  const text = 'Great over from the opening bowler.'
  const chatResponse = await fetch(`http://127.0.0.1:${ports[0]}/api/matches/${id}/chat`, {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + signToken(admin), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text })
  })
  assert.equal(chatResponse.status, 201)
  await waitFor(active, () => active.every(fan => fan.chat.some(message => message.body === text)))
  console.log('All 50 fans received a chat message posted on one replica.')
} finally {
  for (const viewer of viewers) viewer.socket.terminate()
  observer.disconnect()
  redis.disconnect()
  await Promise.allSettled(processes.map(({ child, exited, output }) => {
    output.close()
    child.kill()
    return exited
  }))
  try {
    for (const table of ['chat_messages', 'balls', 'innings', 'match_cycles']) {
      await pool.query(`DELETE FROM ${table} WHERE match_id = $1`, [id])
    }
    await pool.query('DELETE FROM matches WHERE id = $1', [id])
    await pool.query('DELETE FROM users WHERE id = $1', [admin])
  } finally {
    await pool.end()
  }
}
