import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import WebSocket from 'ws'
import { attachMatchWebSocket } from '../websocket/matchWebSocket.js'

function connect(server, matchId, since) {
  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=${matchId}&since=${since}`)
  const events = []
  socket.on('error', () => {})
  socket.on('message', message => events.push(JSON.parse(message)))
  return { socket, events }
}

async function waitFor(check) {
  const end = Date.now() + 2500
  while (!check()) {
    if (Date.now() >= end) assert.fail('Timed out waiting for a WebSocket event')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

test('replay stays ordered when another ball arrives during catch-up', async t => {
  const balls = []
  const append = () => balls.push({ type: 'ball', matchId: 'demo', seq: balls.length + 1 })
  append()
  append()
  append()
  const paused = Promise.withResolvers()
  const started = Promise.withResolvers()
  let delayReplay = true
  const server = createServer()
  const close = attachMatchWebSocket(server, {
    readChat: null,
    getSequence: async id => id === 'demo' ? balls.length : null,
    readBatch: async (_id, since, through) => {
      if (since === 0 && delayReplay) {
        delayReplay = false
        started.resolve()
        await paused.promise
      }
      return balls.filter(ball => ball.seq > since && ball.seq <= through).slice(0, 2)
    }
  })
  t.after(() => { paused.resolve(); close(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const live = connect(server, 'demo', 3)
  await waitFor(() => live.events.some(event => event.type === 'ready'))

  const joining = connect(server, 'demo', 0)
  await Promise.race([started.promise, waitFor(() => !delayReplay)])
  append()
  await waitFor(() => live.events.some(event => event.seq === 4))
  paused.resolve()
  await waitFor(() => joining.events.some(event => event.type === 'ready'))
  assert.deepEqual(joining.events.map(event => [event.type, event.seq]), [
    ['ball', 1], ['ball', 2], ['ball', 3], ['ball', 4], ['ready', 4]
  ])
  joining.socket.close()
  await once(joining.socket, 'close')
  append()
  append()
  const resumed = connect(server, 'demo', 4)
  await waitFor(() => resumed.events.some(event => event.type === 'ready'))
  append()
  await waitFor(() => resumed.events.some(event => event.seq === 7))
  assert.deepEqual(resumed.events.map(event => [event.type, event.seq]), [
    ['ball', 5], ['ball', 6], ['ready', 6], ['ball', 7]
  ])
  const other = connect(server, 'other', 0)
  const [code] = await once(other.socket, 'close')
  assert.equal(code, 1008)
  assert.deepEqual(other.events, [])
})

test('reject a malformed replay cursor before upgrading', async t => {
  const server = createServer()
  const close = attachMatchWebSocket(server)
  t.after(() => { close(); server.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { socket } = connect(server, 'demo', -1)
  const [error] = await once(socket, 'error')
  assert.match(error.message, /400/)
})
