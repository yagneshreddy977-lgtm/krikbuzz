import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import WebSocket from 'ws'
import { pool } from '../db/databasePool.js'
import { advanceMatch } from '../db/matchRepository.js'
import { startInningsSummaryWorker } from '../services/ai/inningsSummaryWorker.js'
import { attachMatchWebSocket } from '../websocket/matchWebSocket.js'

if (process.env.NODE_ENV === 'production') throw Error('Use an isolated, migrated development database')
const { rows: [{ schema }] } = await pool.query('SELECT current_schema() AS schema')
if (schema !== process.env.INNINGS_SUMMARY_TEST_SCHEMA) throw Error('Run npm run summaries:test')
process.env.JWT_SECRET = randomBytes(48).toString('hex')

const id = 'summary-test-' + randomUUID()
const inningsPath = `/api/matches/${id}/commentary/1/summaries`
const releaseModel = Promise.withResolvers()
const modelRequests = []
const provider = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const { messages } = JSON.parse(body)
  modelRequests.push(JSON.parse(messages[1].content))
  const first = modelRequests.length === 1
  if (first) await releaseModel.promise
  res.setHeader('Content-Type', 'application/json')
  const content = first ? '["extras", "batting"]' : '["boundaries", "Australia scored 999 runs."]'
  res.end(JSON.stringify({ choices: [{ message: { content } }] }))
})
provider.listen(0, '127.0.0.1')
await once(provider, 'listening')
process.env.AI_BASE_URL = `http://127.0.0.1:${provider.address().port}/v1/`
process.env.AI_API_KEY = 'local-summary-test'
process.env.AI_MODEL = 'summary-test'

const { app } = await import('../app.js')
const server = app.listen(0, '127.0.0.1')
const closeSockets = attachMatchWebSocket(server)
await once(server, 'listening')
const origin = `http://127.0.0.1:${server.address().port}`
const workers = []
let socket

async function getSummaries() {
  const response = await fetch(origin + inningsPath, { signal: AbortSignal.timeout(3000) })
  assert.equal(response.status, 200)
  return (await response.json()).summaries
}

async function until(read, done) {
  const deadline = Date.now() + 5000
  for (;;) {
    const value = await read()
    if (done(value)) return value
    assert.ok(Date.now() < deadline, 'Timed out waiting for an innings summary')
    await delay(40)
  }
}

function deliver(outcome = {}) {
  return advanceMatch(id, { outcome(match) {
    const innings = match.innings.at(-1)
    const bowlerId = match.teams[innings.number === 1 ? 1 : 0].playerIds[0]
    return typeof outcome === 'function' ? outcome(innings, bowlerId) : { bowlerId, ...outcome }
  } })
}

try {
  await pool.query("INSERT INTO matches (id, team_a, team_b, overs) VALUES ($1, 'india', 'australia', 1)", [id])
  await deliver({ extraType: 'wide', extras: 1 })
  assert.deepEqual(await getSummaries(), [])
  assert.equal((await fetch(origin + inningsPath.replace('/1/', '/999/'))).status, 404)
  const wrongMethod = await fetch(origin + inningsPath, { method: 'POST' })
  assert.equal(wrongMethod.status, 405)
  assert.match(wrongMethod.headers.get('allow'), /GET/)

  const seen = []
  socket = new WebSocket(origin.replace('http:', 'ws:') + '/ws?matchId=' + id + '&since=1')
  socket.on('message', frame => seen.push(JSON.parse(frame)))
  await until(() => seen, events => events.some(event => event.type === 'ready'))
  workers.push(startInningsSummaryWorker({ matchId: id }), startInningsSummaryWorker({ matchId: id }))

  await deliver({ batRuns: 6, boundary: 6 })
  await deliver({ batRuns: 4, boundary: 4 })
  const wicket = await deliver((innings, bowlerId) => ({ bowlerId, dismissal: { type: 'bowled', batterId: innings.strikerId } }))
  await deliver({ batRuns: 1 })
  await deliver()
  const finish = await deliver()
  assert.equal(finish.inningsEnded, true)
  assert.equal(finish.scoreAfter.overs, '1.0')
  assert.equal(finish.scoreAfter.runs, 12)
  const fallback = await until(getSummaries, rows => rows[0]?.pending && rows[0].highlights?.length === 3)
  assert.deepEqual(fallback[0], {
    innings: 1, pending: true, source: 'scorecard', highlights: [
      'India finished on 12/1 after 1.0 overs.', `${wicket.batter} scored 10 runs from 3 balls.`, 'Over 1 produced 12 runs.'
    ]
  })
  await until(() => modelRequests, requests => requests.length > 0)
  assert.equal(modelRequests.length, 1)
  assert.ok(modelRequests[0].candidates.some(item => item.text === 'The innings included 1 four and 1 six.'))

  const next = await deliver({ batRuns: 6, boundary: 6 })
  await until(() => seen, events => events.some(event => event.type === 'ball' && event.seq === next.seq))
  assert.equal(next.innings, 2)
  assert.equal(modelRequests.length, 1)
  releaseModel.resolve()
  const ai = await until(getSummaries, rows => rows[0]?.source === 'ai' && !rows[0].pending)
  assert.deepEqual(ai[0].highlights, [
    'India finished on 12/1 after 1.0 overs.', 'Extras contributed 1 run.', `${wicket.batter} scored 10 runs from 3 balls.`
  ])

  await deliver({ batRuns: 6, boundary: 6 })
  const winningWide = await deliver({ extraType: 'wide', extras: 1 })
  assert.equal(winningWide.inningsEnded, true)
  assert.ok(winningWide.result)
  const completed = await until(getSummaries, rows => rows.length === 2 && rows.every(row => !row.pending && row.highlights?.length === 3))
  assert.deepEqual(completed[1], {
    innings: 2, pending: false, source: 'scorecard', highlights: [
      'Australia finished on 13/0 after 0.2 overs.', `${winningWide.batter} scored 12 runs from 2 balls.`, 'Over 1 produced 13 runs.'
    ]
  })
  assert.equal(modelRequests.length, 2, 'Concurrent workers claim each finished innings once')
  assert.equal(modelRequests[1].score, 'Australia finished on 13/0 after 0.2 overs.')

  await deliver()
  assert.deepEqual(await getSummaries(), completed, 'Completed summaries stay with the previous match cycle')
  const currentCycle = await fetch(origin + inningsPath.replace('/1/', '/2/')).then(response => response.json())
  assert.deepEqual(currentCycle, { summaries: [] })
  console.log('Verified both innings against stored runs, wickets, extras, batter totals and legal balls.')
  console.log('AI selected only approved highlights. Invented text was rejected and the scorecard fallback stayed visible.')
  console.log('The live ball feed continued during generation, and archived summaries stayed with their match cycle.')
} finally {
  releaseModel.resolve()
  for (const stop of workers) stop()
  socket?.terminate()
  closeSockets()
  await Promise.all([server, provider].map(listener => new Promise(resolve => listener.close(resolve))))
  for (const table of ['balls', 'innings', 'match_cycles', 'matches']) {
    await pool.query(`DELETE FROM ${table} WHERE ${table === 'matches' ? 'id' : 'match_id'}=$1`, [id])
  }
  await pool.end()
}
